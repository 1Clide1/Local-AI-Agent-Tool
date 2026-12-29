/**
 * What the app knows itself, like skills that nobody has to add. Agents get only what fits their goal, once at the start. Small models know
 * how to write code, but not which free sources really answer today and what their fields are called, and lose most of their time with that.
 */
interface Know { title: string; when: RegExp; text: string }

const KNOWN: Know[] = [
  {
    title: 'Web apps with Node.js and TypeScript',
    when: /^(?![\s\S]*\b(?:python|django|flask|php|rust|go lang|next\.?js|nuxt|svelte|react|vue|angular)\b)[\s\S]*\b(?:web ?(?:app|page|site)|website|localhost|browser|server|dashboard)\b/i,
    text: `- Few files are enough: src/server.ts (Express: static files from public, and /api/... for data), src/client.ts (the page), public/index.html, public/style.css.
- package.json: "type": "module", "build": "tsc -p tsconfig.json && esbuild src/client.ts --bundle --outfile=public/client.js", "start": "node dist/server.js". Install once: npm install express chart.js, and npm install -D typescript esbuild @types/express @types/node.
- tsconfig.json: "target": "ES2022", "module": "NodeNext", "moduleResolution": "NodeNext", "outDir": "dist", "rootDir": "src", "strict": true, "skipLibCheck": true, "lib": ["ES2022", "DOM", "DOM.Iterable"]. Imports between own files end in .js. There is no require and no __dirname: use process.cwd() for the folder of the app.
- The page asks only its own server, and the server asks the internet. That avoids blocked requests, and the server can keep answers for a few minutes.
- When you rewrite an app, delete the old files that nothing uses any more, and correct README.md.`,
  },
  {
    title: 'React with Vite and Tailwind',
    when: /^(?![\s\S]*\b(?:next\.?js|nuxt|svelte|vue|angular)\b)[\s\S]*\b(?:shad ?cn|tailwind|daisy ?ui|headless ?ui|mern)\b/i,
    text: `- Vite 7 and newer need Node.js 20.19. Only with an older one ("node --version"), install exactly: npm install react react-dom, and npm install -D vite@6 @vitejs/plugin-react@4 tailwindcss@4 @tailwindcss/vite@4 typescript @types/react @types/react-dom @types/node.
- One package.json for everything. Keep the page apart from the server: web/index.html with <script type="module" src="/src/main.tsx"></script>, web/src/main.tsx, and web/src/index.css with only the line @import "tailwindcss"; Tailwind 4 has no tailwind.config.js and no "@tailwind base".
- vite.config.ts: import path from 'node:path'; import tailwindcss from '@tailwindcss/vite'; import react from '@vitejs/plugin-react'; import { defineConfig } from 'vite'; export default defineConfig({ root: 'web', plugins: [react(), tailwindcss()], resolve: { alias: { '@': path.resolve('web/src') } }, build: { outDir: '../public', emptyOutDir: true } }); This empties public with every build, so nothing else may be kept there.
- tsconfig.json is for the page: "module": "ESNext", "moduleResolution": "Bundler", "jsx": "react-jsx", "noEmit": true, "types": ["vite/client"], "paths": { "@/*": ["./web/src/*"] }, "include": ["web/src"]. The server gets a tsconfig.server.json of its own.
- Build: "vite build && tsc -p tsconfig.server.json".`,
  },
  {
    title: 'shadcn/ui',
    when: /\bshad ?cn\b/i,
    text: `- Only after the page has its files and tsconfig.json has the paths: npx --yes shadcn@latest init -y -b radix -p nova, and then for example npx --yes shadcn@latest add card button badge table skeleton -y. Warnings about the engine are fine. The parts land in components/ui. Use them, and do not write your own.
- Dark mode: the class "dark" on <html>, and colors such as bg-background, text-foreground, bg-card and text-muted-foreground, which change by themselves.`,
  },
  {
    title: 'daisyUI',
    when: /\bdaisy ?ui\b/i,
    text: `- npm install -D daisyui, and in the CSS file after @import "tailwindcss"; these lines: @plugin "daisyui" { themes: light --default, dark --prefersdark; } There is no tailwind.config.js for it.
- It is only class names, without components to import: btn btn-primary, input, select, checkbox, badge, card with card-body, join for grouped buttons, modal on a <dialog>, alert, navbar. Dark mode: data-theme="dark" on <html>. Colors that change by themselves: bg-base-100, bg-base-200, text-base-content.`,
  },
  {
    title: 'Headless UI',
    when: /\bheadless ?ui\b/i,
    text: `- npm install @headlessui/react. Parts: import { Dialog, DialogBackdrop, DialogPanel, DialogTitle, Menu, MenuButton, MenuItems, MenuItem, Listbox, ListboxButton, ListboxOptions, ListboxOption, Switch } from '@headlessui/react'. They bring the keyboard and the focus, and no look at all, so give them classes of Tailwind. In Next.js, the file starts with 'use client'.
- <Dialog open={open} onClose={setOpen}> needs a DialogPanel inside. Style states with data-focus:, data-selected: and data-checked: in front of a class.`,
  },
  {
    title: 'MongoDB with Mongoose',
    when: /\b(?:mongo\w*|mern|mean stack)\b/i,
    text: `- npm install express mongoose. Keep createApp() in src/app.ts, and only connect and listen in src/server.ts, so that tests can start the app on a free port (listen(0)).
- schema.set('toJSON', { transform: (_doc, { _id, __v, ...rest }) => ({ id: String(_id), ...rest }) }) gives the page an "id". A text gets required: true, trim: true, and a fixed choice gets enum.
- Before every search by id: isValidObjectId(id), otherwise a wrong id becomes an error 500 instead of 404. Change with findByIdAndUpdate(id, changes, { returnDocument: 'after', runValidators: true }). Express 5 passes errors of async functions on by itself: a last app.use((error, req, res, next) => ...) answers 400 for mongoose.Error.ValidationError.
- Tests: node:test with tsx ("test": "tsx --test tests/*.test.ts"), a database of their own with process.pid in its name, and at the end dropDatabase(), disconnect(), server.close() and server.closeAllConnections(). Otherwise the tests never end.`,
  },
  {
    title: 'Next.js',
    when: /\bnext\.?js\b/i,
    text: `- npm install next react react-dom, and npm install -D typescript @types/react @types/react-dom @types/node tailwindcss @tailwindcss/postcss vitest. "build": "next build", "start": "next start". Files: src/app/layout.tsx, page.tsx, globals.css, and api/<name>/route.ts with export async function GET(request: Request). In api/<name>/[id]/route.ts, params is a Promise: { params }: { params: Promise<{ id: string }> }.
- Tailwind 4: postcss.config.mjs with export default { plugins: { '@tailwindcss/postcss': {} } }; and globals.css with @import "tailwindcss"; and @custom-variant dark (&:where(.dark, .dark *)); for a class "dark" on <html>. The html element gets suppressHydrationWarning if a script sets the class.
- Pages and routes that read a database get export const dynamic = 'force-dynamic'; so that a build never keeps an old answer. An empty answer: new Response(null, { status: 204 }).
- tsconfig.json: "moduleResolution": "bundler", "module": "esnext", "jsx": "react-jsx", "noEmit": true, "paths": { "@/*": ["./src/*"] }, "plugins": [{ "name": "next" }].
- Tests with vitest ("test": "vitest run"): import the functions of route.ts, and call them with new Request('http://test/api/...'). vitest.config.ts needs resolve: { alias: { '@': path.resolve('src') } }. An open server keeps port 3000, so stop it before you build again.`,
  },
  {
    title: 'Prisma with SQLite',
    when: /\bprisma\b/i,
    text: `- Install the same version of all three, because the newest ones do not fit together: npm install prisma@7 @prisma/client@7 @prisma/adapter-better-sqlite3@7.
- prisma/schema.prisma: generator client { provider = "prisma-client" output = "../src/generated/prisma" } and datasource db { provider = "sqlite" }, without a url. The address stands in prisma.config.ts: import { defineConfig } from 'prisma/config'; export default defineConfig({ schema: 'prisma/schema.prisma', migrations: { path: 'prisma/migrations' }, datasource: { url: process.env.DATABASE_URL ?? 'file:./data/app.db' } });
- src/lib/db.ts: import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3'; import { PrismaClient } from '@/generated/prisma/client'; export const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL ?? 'file:./data/app.db' }) });
- The folder data must exist. After every change of the schema: npx prisma migrate dev --name <what>, and then npx prisma generate, which does not happen by itself. Scripts: "postinstall": "prisma generate", and "start": "prisma migrate deploy && next start", which creates a missing database.
- SQLite has no lists, so tags are a model of their own. Error code P2002 means that a unique value exists already, and P2025 that nothing was found.
- Tests: DATABASE_URL=file:./data/test.db in "env" of the test settings, fileParallelism: false, and a globalSetup that deletes this file and runs npx prisma migrate deploy.`,
  },
  {
    title: 'What makes an app good',
    when: /\b(?:web ?(?:app|page|site)|website|dashboard|landing page|hero|front ?end|user interface|ui)\b/i,
    text: `- Look: one accent color, one font, much room, and the same distances everywhere. A hero says in one short line what the app is for, and shows something real of it, such as the best value of today, not empty decoration. No emojis as icons.
- Light and dark mode: follow prefers-color-scheme at first, offer a button, remember the choice in localStorage, and set it before the page is drawn. Graphs need readable colors in both.
- Every list has a state for loading, for an error with a button to try again, and for being empty. It works from 360px width, with the keyboard, with labels for buttons that only show an icon, and with prefers-reduced-motion.
- Code: small files with one task each, types instead of any, no copied code, no keys or paths of this computer, and time limits for requests to the internet. Numbers and dates with Intl.
- Every number says what it is and for which time, and that is exactly what the code calculates: "today" is not the change of 7 days. Look at the page once like somebody who sees it for the first time, and correct what is wrong, empty, cut off or not explained.`,
  },
  {
    title: 'Rewriting an app that exists',
    when: /\b(?:re-?writ\w*|port|convert|migrat\w*|turn .{1,60} into|same as|like the original|original app|rebuild)\b/i,
    text: `- First read the old code and write down as a list what it does: its sources, what it shows, how it stores and for how long, and what happens without internet or with a failed request. Keep all of it, unless the goal says otherwise. Ask the same addresses with the same parameters, such as the range of days, and calculate every value in the same way.
- Prove it: write tests with node:test that check this list one by one, and make "npm test" run them. Import the real functions, give them a fake fetch and a new folder of their own (fs.mkdtempSync), and compare what comes out. Tests run at the same time, so two of them may never use the same file or port. A test that checks that a file exists, that looks for words in the code, or that only compares its own sample data proves nothing.
- In the report, say for every point of the list whether it behaves the same.`,
  },
  {
    title: 'Graphs in the browser',
    when: /\b(?:graphs?|charts?|plots?|sparklines?|diagrams?)\b/i,
    text: `- Chart.js: import { Chart, registerables } from 'chart.js'; Chart.register(...registerables); new Chart(canvas, { type: 'line', data: { labels, datasets: [{ data, borderColor, pointRadius: 0 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } } }).
- Every canvas stands in a div of its own with a fixed height, such as 140px. Without it, the graph grows forever. Call destroy() on the old chart before you draw a new one on the same canvas.
- Prices below 1 need more digits, also on the axis: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumSignificantDigits: 4 }). Otherwise a cheap coin shows $0.00 everywhere.`,
  },
  {
    title: 'Free sources for prices, which need no key',
    when: /\b(?:crypto\w*|coins?|stocks?|shares|prices?|exchange rates?|currenc\w+|market)\b/i,
    text: `- Crypto: https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=24h returns a list with id, symbol, name, image, current_price, price_change_percentage_24h (can be null), and sparkline_in_7d.price, the prices of 7 days for a graph. One call has everything. Only a few calls per minute are allowed, so ask once, keep the answer for 5 minutes, and never ask per coin.
- Stable coins: the same address with &category=stablecoins. To leave them out of other lists, compare the id with this list.
- Stocks: https://query1.finance.yahoo.com/v8/finance/chart/AAPL?range=7d&interval=1d, one call per symbol, with the header User-Agent: Mozilla/5.0. In chart.result[0]: meta.regularMarketPrice, meta.longName, timestamp (seconds), and indicators.quote[0].close (some are null). meta.chartPreviousClose is the price from before the whole range, not of yesterday: with range=7d it gives the change of 7 days, and with range=1mo of a month.
- Stocks that rise the most today, already ranked: https://query1.finance.yahoo.com/v1/finance/screener/predefined/saved?scrIds=day_gainers&count=10, with the same header. In finance.result[0].quotes: symbol, shortName, regularMarketPrice, regularMarketChangePercent, which is the change of today. Their graphs come from the address above, but not their change.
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
