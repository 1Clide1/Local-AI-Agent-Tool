/** Shown whenever trading or investing comes up. It informs and never blocks: what happens with the money is the user's decision. */
export const FINANCE_RISK =
  'Trading with real money can lose all of it, quickly. Models on your computer make mistakes, misread numbers, and are too slow to react to sudden price changes. Try the plan with a test account of your exchange first, ' +
  'use a key that cannot withdraw money, and set a limit there that you can afford to lose. This is not financial advice.';

const SUBJECT = /\b(stocks?|shares?|crypto\w*|bitcoin|btc|ethereum|eth|solana|forex|futures|etfs?|options? (?:contracts?|trading)|derivatives?|securities|commodit(?:y|ies)|coins?|tokens?)\b/i;
const ACTION = /\b(trad(?:e|es|ing|er)|buy|sell|invest(?:s|ing|ment)?|short(?:ing)?|orders?|portfolio|day.?trad\w*|leverage)\b/i;
const CLEAR = /\b(trading (?:bot|api|account|strateg\w+)|day.?trad\w*|brokerage|stock market|(?:real|live) (?:money|trades?|orders?)|invest (?:my|in|real))\b/i;
/** Services through which an order can be placed. */
const EXCHANGE = /\b(binance|kraken|coinbase|alpaca\.markets|bybit|okx|bitfinex|kucoin|gemini\.com|interactivebrokers|ibkr|oanda|robinhood|etrade|tradier|ccxt)\b/i;

/** In an address, this only says how a list is sorted, such as order=market_cap_desc. */
const SORTING = /\border=\w*(?:asc|desc)\b/gi;

/** Whether a goal, a message or a command is about trading or investing. */
export const isAboutTrading = (text: string): boolean => CLEAR.test(text) || EXCHANGE.test(text) || (SUBJECT.test(text) && ACTION.test(text.replace(SORTING, ' ')));
