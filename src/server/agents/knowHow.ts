/**
 * What the app knows itself, like skills that nobody has to add. Agents get only what fits their goal, once at the start. Small models know
 * how to write code, but not which free sources really answer today and what their fields are called, and lose most of their time with that.
 */
interface Know { title: string; when: RegExp; text: string }

const KNOWN: Know[] = [
  {
    title: 'Web apps with Node.js and TypeScript',
    when: /\b(?:web ?(?:app|page|site)|website|localhost|browser|server|dashboard)\b(?![\s\S]*\b(?:python|django|flask|php|rust|go lang)\b)/i,
    text: `- Few files are enough: src/server.ts (Express: static files from public, and /api/... for data), src/client.ts (the page), public/index.html, public/style.css.
- package.json: "type": "module", "build": "tsc -p tsconfig.json && esbuild src/client.ts --bundle --outfile=public/client.js", "start": "node dist/server.js". Install once: npm install express chart.js, and npm install -D typescript esbuild @types/express @types/node.
- tsconfig.json: "target": "ES2022", "module": "NodeNext", "moduleResolution": "NodeNext", "outDir": "dist", "rootDir": "src", "strict": true, "skipLibCheck": true, "lib": ["ES2022", "DOM", "DOM.Iterable"]. Imports between own files end in .js. There is no require and no __dirname: use process.cwd() for the folder of the app.
- The page asks only its own server, and the server asks the internet. That avoids blocked requests, and the server can keep answers for a few minutes.
- When you rewrite an app, delete the old files that nothing uses any more, and correct README.md.`,
  },
  {
    title: 'Graphs in the browser',
    when: /\b(?:graphs?|charts?|plots?|sparklines?|diagrams?)\b/i,
    text: `- Chart.js: import { Chart, registerables } from 'chart.js'; Chart.register(...registerables); new Chart(canvas, { type: 'line', data: { labels, datasets: [{ data, borderColor, pointRadius: 0 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } } }).
- Every canvas stands in a div of its own with a fixed height, such as 140px. Without it, the graph grows forever. Call destroy() on the old chart before you draw a new one on the same canvas.`,
  },
  {
    title: 'Free sources for prices, which need no key',
    when: /\b(?:crypto\w*|coins?|stocks?|shares|prices?|exchange rates?|currenc\w+|market)\b/i,
    text: `- Crypto: https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=24h returns a list with id, symbol, name, image, current_price, price_change_percentage_24h (can be null), and sparkline_in_7d.price, the prices of 7 days for a graph. One call has everything. Only a few calls per minute are allowed, so ask once, keep the answer for 5 minutes, and never ask per coin.
- Stable coins: the same address with &category=stablecoins. To leave them out of other lists, compare the id with this list.
- Stocks: https://query1.finance.yahoo.com/v8/finance/chart/AAPL?range=1mo&interval=1d, one call per symbol, with the header User-Agent: Mozilla/5.0. In chart.result[0]: meta.regularMarketPrice, meta.chartPreviousClose, meta.longName, timestamp (seconds), and indicators.quote[0].close (some are null).
- Exchange rates: https://api.frankfurter.dev/v1/latest?base=USD.
- Keep the last good answer, and show it with its time if a source does not answer.`,
  },
  {
    title: 'Weather, which needs no key',
    when: /\b(?:weather|forecast|temperature)\b/i,
    text: `- https://api.open-meteo.com/v1/forecast?latitude=52.5&longitude=13.4&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto. Places by name: https://geocoding-api.open-meteo.com/v1/search?name=Berlin&count=5.`,
  },
];

/** The parts that fit a goal, as text for the agents. */
export function knowHowFor(goal: string): { titles: string[]; text: string } {
  const fitting = KNOWN.filter(({ when }) => when.test(goal));
  if (fitting.length === 0) return { titles: [], text: '' };
  return { titles: fitting.map(({ title }) => title), text: `\n\nWhat this app knows that helps here. It was tried, so use it and do not search for other sources unless one of these fails:\n${fitting.map(({ title, text }) => `${title}:\n${text}`).join('\n')}` };
}
