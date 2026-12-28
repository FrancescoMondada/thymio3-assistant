// The Brain: a small language model, WebLLM (WebGPU only, fast) or transformers.js (GPU or CPU).
// Both return the same thing: the text, the time to the first piece (= the time spent reading the instructions and the sentence), the total
// time, the number of pieces (tokens) and the speed.
import { webllmId, tjsDtype, WEBLLM_STORAGE_BUFFERS } from './models.js';
import { tjsProgress } from './progress.js';
import { scriptMessages } from './pyscript.js';
import { chatMessages } from './chat.js';
import { t } from './i18n.js';

export async function loadLlm({ entry, device, hasF16, onProgress }) {
  const t0 = performance.now();
  if (entry.engine === 'webllm') {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter) throw new Error(t('WebLLM a besoin de WebGPU, que ce navigateur n’offre pas.'));
    if (adapter.limits.maxStorageBuffersPerShaderStage < WEBLLM_STORAGE_BUFFERS) throw new Error(t('L’accès à la puce graphique est trop limité ici. Ouvre cette page avec Chrome à jour.'));
    const webllm = await import('@mlc-ai/web-llm');
    const id = webllmId(entry, hasF16);
    const info = webllm.prebuiltAppConfig.model_list.find((m) => m.model_id === id);
    if (!info) throw new Error(`WebLLM has no model called ${id}`);
    const engine = await webllm.CreateMLCEngine(id, { initProgressCallback: (p) => onProgress?.(p.progress, p.text) });
    return { kind: 'webllm', engine, entry, label: id, device: 'webgpu', loadMs: performance.now() - t0, gpuMemoryMB: info.vram_required_MB };
  }
  const { pipeline } = await import('@huggingface/transformers');
  const dtype = tjsDtype(entry, device, hasF16);
  const gen = await pipeline('text-generation', entry.repo, { device, dtype, progress_callback: tjsProgress(onProgress) });
  return { kind: 'tjs', gen, entry, label: `${entry.repo} (${dtype})`, device, loadMs: performance.now() - t0 };
}

// mode 'script': a short Python program for the request (see pyscript.js), not forced to any shape; an empty program means "this is a question".
// mode 'chat': one or two spoken sentences (see chat.js), for the questions that have no program.
export async function runLlm(handle, userText, { lang, mode = 'script', maxTokens, onToken } = {}) {
  maxTokens ??= mode === 'chat' ? 80 : 200;
  // Qwen3 can "think" for a long time before answering; its own switch turns that off.
  const asked = userText + (handle.entry.qwen3 ? ' /no_think' : '');
  const messages = mode === 'chat' ? chatMessages(lang, asked) : scriptMessages(lang, asked);
  const t0 = performance.now();
  let text = '', ttft = NaN, tokens = 0, promptTokens = NaN;
  const pieces = [];                                  // the text as it came, one piece at a time (for the transparent view)
  const sawText = (delta) => {
    if (!delta) return;
    if (!Number.isFinite(ttft)) ttft = performance.now() - t0;
    text += delta;
    pieces.push(delta);
    onToken?.(text);
  };

  if (handle.kind === 'webllm') {
    const request = { messages, stream: true, stream_options: { include_usage: true }, max_tokens: maxTokens, temperature: 0 };
    const stream = await handle.engine.chat.completions.create(request);
    let usage = null;
    for await (const chunk of stream) {
      sawText(chunk.choices?.[0]?.delta?.content);
      if (chunk.usage) usage = chunk.usage;
    }
    tokens = usage?.completion_tokens ?? 0;
    promptTokens = usage?.prompt_tokens ?? NaN;
  } else {
    const { TextStreamer } = await import('@huggingface/transformers');
    const streamer = new TextStreamer(handle.gen.tokenizer, {
      skip_prompt: true,
      skip_special_tokens: true,
      callback_function: sawText,
      token_callback_function: () => { tokens++; if (!Number.isFinite(ttft)) ttft = performance.now() - t0; },
    });
    await handle.gen(messages, { max_new_tokens: maxTokens, do_sample: false, streamer });
  }

  const totalMs = performance.now() - t0;
  const decodeMs = totalMs - (Number.isFinite(ttft) ? ttft : 0);
  return {
    text, pieces, ttftMs: ttft, totalMs, tokens, promptTokens,
    tokPerS: tokens > 1 && decodeMs > 0 ? (tokens - 1) / (decodeMs / 1000) : NaN,
  };
}

export async function disposeLlm(handle) {
  try {
    if (handle?.kind === 'webllm') await handle.engine.unload();
    else await handle?.gen?.dispose?.();
  } catch { /* already gone */ }
}
