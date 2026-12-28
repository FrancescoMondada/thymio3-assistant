// The models the page can try. Sizes come from the Hugging Face file listings (checked 2026-12-20) and are what is
// downloaded the first time; the browser keeps them afterwards. WebLLM sizes come from its own model list at run time.

export const LANGS = {
  fr: { name: 'Français', whisper: 'french' },
  en: { name: 'English', whisper: 'english' },
  de: { name: 'Deutsch', whisper: 'german' },
  it: { name: 'Italiano', whisper: 'italian' },
};

// Speech to text: Whisper is multilingual (Moonshine has no French). Weights: GPU = encoder fp32 + decoder q4, CPU = q8.
export const STT_MODELS = [
  { id: 'whisper-tiny', repo: 'Xenova/whisper-tiny', label: 'Whisper tiny', mb: { webgpu: 120, wasm: 41 } },
  { id: 'whisper-base', repo: 'Xenova/whisper-base', label: 'Whisper base', mb: { webgpu: 206, wasm: 77 } },
  // sizes from the files of the repository (encoder fp32 353 + decoder q4 233 on the GPU; encoder q8 92 + decoder q8 157 on the CPU); never downloaded before 'Load'
  { id: 'whisper-small', repo: 'Xenova/whisper-small', label: 'Whisper small', mb: { webgpu: 586, wasm: 249 } },
];

// Small language models. `engine`: 'webllm' (WebGPU only, fastest, can force JSON) or 'tjs' (transformers.js: WebGPU or CPU).
export const LLM_MODELS = [
  { id: 'webllm-qwen25-05', engine: 'webllm', model: 'Qwen2.5-0.5B-Instruct', label: 'Qwen2.5 0.5B' },
  { id: 'webllm-qwen25-15', engine: 'webllm', model: 'Qwen2.5-1.5B-Instruct', label: 'Qwen2.5 1.5B' },
  { id: 'webllm-coder-05', engine: 'webllm', model: 'Qwen2.5-Coder-0.5B-Instruct', label: 'Qwen2.5 Coder 0.5B (writes code)', mb: { webgpu: 290 } },          // ≈ 494 million numbers × 4.5 bits, not measured
  { id: 'webllm-coder-15', engine: 'webllm', model: 'Qwen2.5-Coder-1.5B-Instruct', label: 'Qwen2.5 Coder 1.5B (writes code)', mb: { webgpu: 882 } },         // measured in the browser's storage, 2026-12-22
  { id: 'webllm-coder-3', engine: 'webllm', model: 'Qwen2.5-Coder-3B-Instruct', label: 'Qwen2.5 Coder 3B (writes code)' },
  { id: 'webllm-qwen3-06', engine: 'webllm', model: 'Qwen3-0.6B', label: 'Qwen3 0.6B', qwen3: true },
  { id: 'webllm-qwen3-17', engine: 'webllm', model: 'Qwen3-1.7B', label: 'Qwen3 1.7B', qwen3: true },
  { id: 'webllm-llama32-1', engine: 'webllm', model: 'Llama-3.2-1B-Instruct', label: 'Llama 3.2 1B' },
  { id: 'webllm-smollm2-360', engine: 'webllm', model: 'SmolLM2-360M-Instruct', label: 'SmolLM2 360M' },
  { id: 'tjs-qwen25-05', engine: 'tjs', repo: 'onnx-community/Qwen2.5-0.5B-Instruct', label: 'Qwen2.5 0.5B', mb: { webgpu: 483, wasm: 512 } },
  { id: 'tjs-qwen3-06', engine: 'tjs', repo: 'onnx-community/Qwen3-0.6B-ONNX', label: 'Qwen3 0.6B', qwen3: true, mb: { webgpu: 570, wasm: 618 } },
  { id: 'tjs-gemma3-270', engine: 'tjs', repo: 'onnx-community/gemma-3-270m-it-ONNX', label: 'Gemma 3 270M', mb: { webgpu: 323, wasm: 545 }, dtype: { webgpu: 'q4', wasm: 'q8' } },
  { id: 'tjs-qwen25-15', engine: 'tjs', repo: 'onnx-community/Qwen2.5-1.5B-Instruct', label: 'Qwen2.5 1.5B', mb: { webgpu: 1222, wasm: 1579 } },
];

// WebLLM runs only on the graphics chip, and asks it for 10 "storage buffers per shader stage" (written in the library, lib/index.js).
// Firefox on a Mac offers 9. The reason it cannot run here: 'none' = no usable chip, 'limited' = the browser gives too little of it, null =
// nothing stops it, or the computer has not been looked at yet (`env`, see env.js).
export const WEBLLM_STORAGE_BUFFERS = 10;
export const webllmProblem = (env) => (!env ? null : !env.gpu || env.gpu.fallback ? 'none' : env.gpu.storageBuffers < WEBLLM_STORAGE_BUFFERS ? 'limited' : null);

// The same for the language model that is chosen, so that nothing is downloaded for an assistant that could not start.
export const gpuProblem = (env, llmId) => (LLM_MODELS.find((x) => x.id === llmId)?.engine === 'webllm' ? webllmProblem(env) : null);

// WebLLM builds its model ids like "Qwen2.5-0.5B-Instruct-q4f16_1-MLC"; GPUs without 16-bit shader support need q4f32_1.
export const webllmId = (entry, hasF16) => `${entry.model}-${hasF16 ? 'q4f16_1' : 'q4f32_1'}-MLC`;

// Transformers.js weights: 4-bit (with 16-bit activations when the GPU has them) on GPU, 8-bit on CPU.
export const tjsDtype = (entry, device, hasF16) => entry.dtype?.[device] || (device === 'webgpu' ? (hasF16 ? 'q4f16' : 'q4') : 'q8');

// Text to speech. Piper voices are those of the library's own mirror (Italian only has the small riccardo voice there).
export const TTS_ENGINES = [
  {
    id: 'piper', label: 'Piper (VITS, WebAssembly)',
    voices: {
      fr: [['fr_FR-siwis-medium', 63], ['fr_FR-siwis-low', 28], ['fr_FR-upmc-medium', 77], ['fr_FR-tom-medium', 63]],
      en: [['en_US-amy-medium', 63], ['en_US-lessac-medium', 63], ['en_GB-alba-medium', 63]],
      de: [['de_DE-thorsten-medium', 63], ['de_DE-kerstin-low', 63]],
      it: [['it_IT-riccardo-x_low', 28]],
    },
  },
  {
    id: 'mms', label: 'MMS-TTS (VITS, transformers.js)',
    voices: { fr: [['Xenova/mms-tts-fra', 38]], en: [['Xenova/mms-tts-eng', 38]], de: [['Xenova/mms-tts-deu', 38]], it: [] },
  },
];
