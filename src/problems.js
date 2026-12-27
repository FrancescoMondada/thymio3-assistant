// The program checker (pyscript.js) writes its reasons in English; here they are said in the language of the page. A reason that is not in
// this list is shown as it is (tests/i18n.test.js goes through every one the checker can give).
import { t, m } from './i18n.js';

const REASONS = [
  [/^triple quotes are not accepted$/, m('les triples guillemets ne sont pas acceptés')],
  [/^a text is not closed$/, m('un texte n’est pas fermé')],
  [/^a text must be short and without a backslash$/, m('un texte doit être court et sans barre oblique inverse')],
  [/^"(?<word>.*)" is not a number$/, m('« {word} » n’est pas un nombre')],
  [/^only plain ASCII characters are accepted$/, m('seuls les caractères simples (sans accents) sont acceptés')],
  [/^the program is too long \((?<n>\d+) characters, at most (?<max>\d+)\)$/, m('le programme est trop long ({n} caractères, au plus {max})')],
  [/^the program is too long \((?<n>\d+) lines, at most (?<max>\d+)\)$/, m('le programme est trop long ({n} lignes, au plus {max})')],
  [/^the first line is indented$/, m('la première ligne est décalée')],
  [/^"(?<word>.*)" is not accepted$/, m('« {word} » n’est pas accepté')],
  [/^names starting with _ are not accepted$/, m('les noms qui commencent par _ ne sont pas acceptés')],
  [/^"(?<word>.*)" is not accepted \(only the robot's basic functions are\)$/, m('« {word} » n’est pas accepté (seulement les fonctions de base du robot)')],
  [/^(?<word>thymio\.\w+) is not accepted$/, m('« {word} » n’est pas accepté')],
  [/^unknown names?: (?<word>.*)$/, m('nom inconnu : {word}')],
  [/^brackets are not balanced$/, m('les parenthèses ne sont pas équilibrées')],
  [/^a block is expected after ":"$/, m('un bloc est attendu après « : »')],
  [/^an unexpected indent follows$/, m('un décalage inattendu suit')],
  [/^indent by 4 spaces$/, m('il faut décaler de 4 espaces')],
  [/^too much indent$/, m('le décalage est trop grand')],
  [/^"(?<word>.*)" without a matching "if"$/, m('« {word} » sans « if » correspondant')],
  [/^the (?<word>for|while) loop must call forward, turn, wait, go\.\.\. \(or it could never be stopped\)$/, m('la boucle {word} doit appeler forward, turn, wait, go… (sinon on ne pourrait jamais l’arrêter)')],
  [/^say\(\) takes a sentence in quotes$/, m('say() attend une phrase entre guillemets')],
  [/^say\(\) takes one sentence in quotes$/, m('say() attend une seule phrase entre guillemets')],
  [/^the program says too many sentences$/, m('le programme dit trop de phrases')],
  [/^the robot cannot tell the colour "(?<word>.*)"$/, m('le robot ne sait pas reconnaître la couleur « {word} »')],
];

export function problemText(problem) {
  const line = /^line (\d+): (.*)$/s.exec(problem);
  const body = line ? line[2] : String(problem);
  const found = REASONS.find(([re]) => re.test(body));
  const said = found ? t(found[1], found[0].exec(body).groups) : body;
  return line ? t('ligne {n} : {what}', { n: line[1], what: said }) : said;
}
