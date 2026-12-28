import { PREFIX } from '../agent/moreTools.js';

interface Asking {
  summary: string;
  explanation?: string;
}

/** Every sentence that asks something, without signs for bold text. */
const questionsIn = (text: string): string[] => (text.replaceAll('*', '').match(/[^.!?\n]+\?/g) ?? []).map((question) => question.trim());

/**
 * What an agent hears that wants to end its work for a question. Most of them are answered by the goal, and the others can be asked while
 * the work goes on. After a no of the user it is different: then only the user decides.
 */
export function askInstead({ summary, explanation = '' }: Asking, { hasAsked, isRefused }: { hasAsked: boolean; isRefused: boolean }): string | undefined {
  if (hasAsked || isRefused || questionsIn(`${summary}\n${explanation}`).length === 0) return undefined;
  return `Your work is not over, so do not end it for a question. Read the goal once more. If the goal already answers it, or you only want to know whether you may begin, go on and follow the goal. If it is really open and changes the result, ask with ${PREFIX}ask_user, with the answers to choose from. Then do the work.`;
}

/** The user has to see the question itself. Some agents only say that they have one, and hide it in the explanation. */
export function withQuestion(summary: string, explanation = ''): string {
  if (questionsIn(summary).length > 0) return summary;
  const questions = questionsIn(explanation).map((question) => question.replace(/^the question:\s*/i, ''));
  return questions.length > 0 ? `${summary}\n\nThe question: ${questions.join(' ')}` : summary;
}
