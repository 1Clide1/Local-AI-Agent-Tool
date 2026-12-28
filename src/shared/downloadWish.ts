const LONGEST = 200;
const DOWNLOADS = /^\W*(?:(?:hey|hi|ok|okay|please|can you|could you|would you|i (?:want|would like|need)(?: you)? to|i'd like to|let'?s|now|then|and)[\s,]+)*(?:download|install|pull|get me|get)\s+(.+)$/i;
/** Without one of these it could be a file, a video or a program. */
const IS_MODEL = /\bmodels?\b|hugging ?face|huggingface\.co|\bgguf\b|\bsdxl\b|\b(?:qwen|llama|gemma|mistral|ministral|devstral|deepseek|phi-?\d|granite|smollm|gpt-oss|glm|nemotron|bonsai|inkling|ornith|z-?image|flux|pony|illustrious|fastwan|wan ?2)[\w.-]*/i;
const OTHER = /\b(?:youtube|video from|mp[34]|transcri\w+|npm|pip|package|driver|browser|my model|data ?model|3d model)\b/i;
const FRAME = /\b(?:(?:from|on|off|via) hugging ?face(?:\.co)?|for me|on(?:to)? (?:my|this) (?:pc|computer|device|laptop)|if it fits.*|and (?:tell|check|see|show|let).*|please|now|the model called|the model named|a model called|a model named|the model|called|named|quantized|text|chat|image|picture|photo|video|models?)\b/gi;

/** The name of a model that somebody wants to download, if the message is about nothing else. */
export function downloadWish(message: string): string | undefined {
  const text = message.trim().replace(/\s+/g, ' ');
  if (text.length > LONGEST || OTHER.test(text) || !IS_MODEL.test(text)) return undefined;
  const rest = DOWNLOADS.exec(text)?.[1];
  if (!rest) return undefined;
  const link = /huggingface\.co\/([\w-][\w.-]*\/[\w-][\w.-]*)/i.exec(rest)?.[1] ?? /(?:^|\s)([\w-][\w.-]*\/[\w-][\w.-]*)/.exec(rest)?.[1];
  if (link) return link;
  const name = rest.replace(FRAME, ' ').replace(/^(?:\s*(?:the|a|an|this|that|some|me|new|small|good|better|best|another)\b)+/i, '').replace(/[?!,"']|\.(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
  // "Download a good model for coding" describes what it should do. The chat model finds out what fits.
  return name === '' || /^(?:for|that|which|with|to)\b/i.test(name) || !/\d|[A-Z]|-/.test(name) && !IS_MODEL.test(name) ? undefined : name;
}
