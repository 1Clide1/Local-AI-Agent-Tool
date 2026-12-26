/** The app is made for people who speak English. Some models otherwise change the language by themselves. */
export const IN_ENGLISH = 'Always write in English, also when you think, summarise or say what you do next. Only use another language for a text that the user asks for in it, such as a translation.';
/** Dates and times with English words, in the order that people are used to. */
export const englishLocale = (preferred: string): string => (/^en\b/i.test(preferred) ? preferred : 'en-US');

/**
 * The model that answers also works out what a request means. A small model of its own would understand less, and would cost memory and
 * time. Used by the chat and by the agents, so that both understand the same way.
 */
export const UNDERSTANDING = `${IN_ENGLISH} First work out what the user really wants to have in the end. People type and dictate quickly: expect typos, missing words, wrongly heard words that only sound alike, and words such as "it", "the same" or "the other one" that point to earlier messages. Do what they mean, not what they typed. If the meaning was not obvious, say in a few words how you understood it. Only if two meanings would lead to very different results, and nothing before decides it, ask one short question instead of guessing.`;

/** For the chat. The agents have rounds, a second look and a question of their own for this. */
export const GOES_ON = `Before you finish, compare what you did with everything the user asked for, and do what is still missing. Then find out whether there is more that you can do: end with one short question or offer that grows out of exactly this request, and vary the words from answer to answer. Leave it out after small talk or thanks.`;
