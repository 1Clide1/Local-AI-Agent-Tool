/**
 * Model types that the app's version of llama.cpp (b13708) can run as a chat model. Newer ones would download and then
 * fail to start. LFM3 is missing on purpose: in our test it never finished preparing in the app. When the engine is updated, copy the names from LLM_ARCH_NAMES in its src/llama-arch.cpp.
 */
export const SUPPORTED_ARCHITECTURES: ReadonlySet<string> = new Set(
  ('llama llama4 qwen2 qwen2moe qwen3 qwen3moe qwen3next qwen3vl qwen3vlmoe qwen35 qwen35moe qwen4exp flint phi3 phimoe gemma3 gemma3n gemma4 ' +
  'mistral3 mistral4 granite granitemoe granitehybrid lfm2 lfm2moe smollm3 gpt-oss glm4 glm4moe nemotron nemotron_h nemotron_h_moe ' +
  'ernie4_5 ernie4_5-moe exaone4 seed_oss hunyuan-dense hunyuan-moe bailingmoe2 bailingmoe3 spark2_5 nanbeige inkling2 inkling2_loop k2-horizon minimax-m2 minimax-m3 ' +
  'cohere2 olmo2 falcon-h1 apertus').split(' '),
);

/** The engine knows these too, but nobody tried them in this app. They are never suggested, only found when the user asks for them by name. */
export const UNTESTED_ARCHITECTURES: ReadonlySet<string> = new Set(
  ('afmoe arcee cohere2moe deepseek2 deepseek32 deepseek4 deepseek41 exaone-moe glm-dsa glm-loop glm5-next granite_swa hy_v3 hy_v4 hy_v4_flash jamba ' +
  'kimi-k3 kimi-k31 kimi-linear laguna mimo2 minicpm5_moe mistral-large4 olmoe step35').split(' '),
);
