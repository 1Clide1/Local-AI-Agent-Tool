import { useEffect, useState, type SyntheticEvent } from 'react';
import { DEFAULT_AGENTS, LOW_SPEC_REASONS, MAX_HELPERS, NO_BROWSER, agentModel, betterModel, helperLimit, mostHelpers, type AgentSettings } from '../shared/agents.js';
import { freeLimit } from '../shared/load.js';
import { isLowSpec } from '../shared/lowSpec.js';
import type { Attachment, Settings, Status } from '../shared/types.js';
import { FINANCE_RISK } from '../shared/finance.js';
import { Button, Details, Input, Select, Summary, TextArea } from './ui/index.js';
import { ALWAYS_ASKS } from './AgentPermissions.js';
import { Greeting } from './Greeting.js';
import { AttachButtons, AttachedFiles } from './AttachBar.js';
import { newId } from './newId.js';
import { SkillPicker } from './SkillPicker.js';
import { MicButton } from './MicButton.js';
import { markSpoken } from './MissionView.js';
import { modelOfAgents } from './agentModels.js';
import { Unavailable } from './Unavailable.js';
import { api } from './api.js';

const WORKS_ALONE: AgentSettings['permissions'] = { read: 'allow', files: 'allow', commands: 'allow', web: 'allow', browser: 'allow', media: 'allow' };

/** What agents mode can do on this computer, and what not. */
function Abilities({ status }: { status: Status }) {
  const isLight = isLowSpec(status.settings);
  const model = modelOfAgents(status);
  const helpers = helperLimit(status.settings, model);
  const better = betterModel(status.models, model?.id, status.settings);
  const hasMedia = status.mediaInstalled.image || status.mediaInstalled.video;
  return (
    <ul className="abilities">
      {helpers === 0
        ? <><li><b>1 main agent.</b> It works alone, one step after another{model ? <>, with {model.id}</> : ''}.</li>{!isLight && <li><Unavailable reason={LOW_SPEC_REASONS.helpers}><b>Sub-agents</b></Unavailable></li>}</>
        : <li><b>1 main agent and up to {helpers} sub-agents, all working at the same time,</b> with {model?.id}. The main agent hands out the parts, corrects and checks them. Settings goes up to {MAX_HELPERS}.</li>}
      {better && <li>If they get stuck or work for more than 10 minutes without a result, <b>{better.id} takes over</b>, because it was right more often in tests.</li>}
      <li><b>Files, commands and web research</b>{isLight ? ' for short goals in small folders.' : ', also for hours.'}</li>
      {!isLight && <li>{!status.hasBrowser ? <Unavailable reason={NO_BROWSER}><b>Clicking and typing on websites</b></Unavailable> : <><b>Clicking and typing on websites</b> in a Chrome window that you can watch.</>}</li>}
      {!isLight && <li>
        {hasMedia ? <><b>Pictures and videos,</b> one at a time. The agents pause for one to two minutes meanwhile.</> : <span className="muted"><b>Pictures and videos:</b> download their models in Settings first.</span>}
      </li>}
    </ul>
  );
}

interface SetupProps {
  status: Status;
  onSave: (agents: AgentSettings) => void;
  onOpenSettings: () => void;
}

/** The first visit: one question about permissions, and what to expect on this computer. */
export function AgentsSetup({ status, onSave, onOpenSettings }: SetupProps) {
  const choose = (permissions: AgentSettings['permissions']) => onSave({ ...status.settings.agents, permissions, isSetUp: true });
  return (
    <section className="agents-start">
      <h1>Agents work on a goal for you</h1>
      <p className="muted">You describe a result. A main agent plans it{isLowSpec(status.settings) ? '' : ', shares the work with sub-agents,'} and keeps going until it is done and checked.</p>
      <h2>What your computer can do here</h2>
      <Abilities status={status} />
      <h2>May they do everyday things without asking?</h2>
      <p className="muted">That is reading, creating and editing files in the folder you choose, running and testing code, and using the web.</p>
      <p className="small muted">{ALWAYS_ASKS}</p>
      <p className="small muted"><b>Trading and money.</b> {FINANCE_RISK}</p>
      <div className="choices">
        <Button variant="primary" onClick={() => choose(WORKS_ALONE)}>Yes, work on your own</Button>
        <Button variant="outline" onClick={() => choose(DEFAULT_AGENTS.permissions)}>No, ask me first</Button>
      </div>
      <p className="small muted">
        With &quot;No&quot;, one answer can cover a whole kind of action until the work ends. You can change every permission by itself in{' '}
        <Button variant="link" onClick={onOpenSettings}>Settings</Button>.
      </p>
    </section>
  );
}

const IDEAS: { title: string; detail: string; goal: string; needsBrowser?: true }[] = [
  { title: 'Build something', detail: 'An app or a website, with tests', goal: 'Build a small web app that ' },
  { title: 'Fix a project', detail: 'Find the problem and repair it', goal: 'Find out why the tests in this folder fail, and fix the code until they pass.' },
  { title: 'Research a topic', detail: 'Compare sources, get a report', goal: 'Research the following and write a report with sources to report.md: ' },
  { title: 'Use a website', detail: 'Click and type in a browser window', goal: 'Open this website in the browser and ', needsBrowser: true },
  { title: 'Crypto terminal', detail: 'A program with live prices', goal: 'Build a terminal program in this folder that shows live crypto prices for BTC, ETH and SOL and refreshes every 10 seconds.' },
];

/** Says in a few words what the agents may do without asking. */
function permissionLine({ permissions }: AgentSettings): string {
  const values = Object.values(permissions);
  if (values.every((v) => v === 'allow')) return 'Everyday actions run without asking.';
  if (values.every((v) => v === 'ask')) return 'Every kind of action asks you first.';
  const count = (value: string) => values.filter((v) => v === value).length;
  return `Of ${values.length} kinds of actions, ${count('allow')} run without asking, ${count('ask')} ask and ${count('off')} are off.`;
}

const VISITS = 'agents-visits';

interface Props {
  status: Status;
  onStarted: (id: string) => void;
  onSpoken: () => void;
  onOpenSettings: () => void;
  onSettings: (change: Partial<Settings>) => void;
  onAgents: (agents: AgentSettings) => void;
  onSkills: (skills: Settings['skills']) => void;
  onError: (e: Error) => void;
}

/** Takes a new goal. The first time with an explanation, and later with the usual greeting. */
export function AgentsWelcome({ status, onStarted, onSpoken, onOpenSettings, onSettings, onAgents, onSkills, onError }: Props) {
  const [goal, setGoal] = useState('');
  const [folder, setFolder] = useState(status.defaultFolder);
  const [check, setCheck] = useState('');
  const [isBusy, setBusy] = useState(false);
  /** The new agents get this ID, so that files can be added before they start. */
  const [id] = useState(newId);
  const [files, setFiles] = useState<Attachment[]>([]);
  const attach = (picked: File[]) => picked.forEach((file) => void api.uploadForAgents(id, file).then((saved) => setFiles((list) => [...list.filter((x) => x.path !== saved.path), saved]), onError));
  const [isFirst] = useState(() => localStorage.getItem(VISITS) === null);
  useEffect(() => localStorage.setItem(VISITS, 'yes'), []);
  const { settings } = status;
  const isLight = isLowSpec(settings);
  const model = modelOfAgents(status);
  const helpers = helperLimit(settings, model);
  const most = model ? mostHelpers(settings, model) : 0;
  const isLoaded = status.model.state === 'ready' && status.engine === 'chat';
  /** The agents load their own model, so nothing has to run yet. */
  const isReady = status.model.state !== 'starting' && (isLoaded || agentModel(status.models, settings) !== undefined);
  const mustLoad = model !== undefined && !(isLoaded && status.model.id === model.id);
  /** A folder that the goal names is found on the way. The agents go there, and show that they did. */
  const start = (text: string) => {
    setBusy(true);
    api.startAgents({ goal: text, folder, check, id, attachments: files }).then((chat) => onStarted(chat.id), onError).finally(() => setBusy(false));
  };
  const submit = (e: SyntheticEvent) => {
    e.preventDefault();
    start(goal);
  };
  const onSaid = (said: string) => {
    const text = goal.trim() ? `${goal.trimEnd()} ${said}` : said;
    setGoal(text);
    onSpoken();
    markSpoken();
    if (isReady && !isBusy) start(text);
  };
  return (
    <section className="agents-start">
      {isFirst ? <h1>What should your agents work on?</h1> : (
        <div className="agents-hello">
          <Greeting settings={settings} onSettings={onSettings} />
        </div>
      )}
      <p className="muted">
        Describe a goal, and the main agent works on it{helpers > 0 && ` with up to ${helpers} sub-agents`} until it is reached.{isLight && ' Small goals work best on this computer.'}
        {isFirst && ' You can close this page meanwhile. The app calls you when it needs you.'}
      </p>
      <div className="ideas">
        {IDEAS.map(({ title, detail, goal: text, needsBrowser }) => {
          const card = (
            <Button type="button" variant="outline" onClick={() => setGoal(text)}>
              <b>{title}</b>
              <span className="small muted">{detail}</span>
            </Button>
          );
          if (isLight && needsBrowser) return null;
          return !status.hasBrowser && needsBrowser ? <Unavailable key={title} reason={NO_BROWSER}>{card}</Unavailable> : <span key={title}>{card}</span>;
        })}
      </div>
      <form className="goal" onSubmit={submit}>
        <label>
          Goal
          <TextArea rows={4} required maxLength={20_000} value={goal} placeholder="Describe the result you want. The clearer, the better." onChange={(e) => setGoal(e.target.value)} />
        </label>
        <div className="pair">
          <label>Folder<Input type="text" required value={folder} onChange={(e) => setFolder(e.target.value)} /></label>
          <Button type="button" variant="outline" onClick={() => api.pickFolder().then((picked) => { if (picked.folder) setFolder(picked.folder); }, onError)}>Choose</Button>
        </div>
        <label>
          <span>Check command <span className="muted">(optional)</span></span>
          <Input type="text" value={check} maxLength={500} placeholder="For example: npm test" onChange={(e) => setCheck(e.target.value)} />
          <span className="small muted">The goal only counts as reached when this succeeds.</span>
        </label>
        {!isLight && <label className="team-size">
          <span>Sub-agents at most <span className="muted">{most > 0 ? `(up to ${most} with this model)` : '(none with this model)'}</span></span>
          <Select value={helpers} disabled={most === 0 || !!status.mission} onChange={(e) => onAgents({ ...settings.agents, helpers: Number(e.target.value) })}>
            {Array.from({ length: most + 1 }, (_, n) => <option key={n} value={n}>{n === 0 ? '0, only the main agent' : n}</option>)}
          </Select>
          <span className="small muted">They share one model. Fewer work at once if less than {freeLimit(settings.computer?.ramGb ?? status.ram.totalGb)} GB of RAM are free.</span>
        </label>}
        <AttachedFiles files={files} onChange={setFiles} />
        <div className="start-row">
          <Button variant="primary" disabled={isBusy || !isReady || !goal.trim()}>{isBusy ? (mustLoad && !status.mission ? 'Loading their model…' : 'Starting…') : status.mission ? 'Add to the line' : 'Start the agents'}</Button>
          {status.speech && settings.voice && <MicButton onText={onSaid} onError={onError} />}
          <AttachButtons onFiles={attach} />
          <SkillPicker skills={settings.skills} kinds={isLowSpec(settings) ? ['text'] : ['text', 'image', 'video']} onChange={onSkills} onError={onError} />
        </div>
        {isReady && status.mission && <p className="small muted">Other agents are working. This goal gets its own main agent and sub-agents, and starts as soon as they are done.</p>}
        {!isReady && <p className="small muted">{status.model.state === 'starting' ? 'The model is still loading.' : 'Start a chat model first, at the top.'}</p>}
      </form>
      {model && <p className="small muted">They work with {model.id}{helpers > 0 ? `, the main agent and up to ${helpers} sub-agents at the same time` : ', one agent alone'}.</p>}
      <p className="small muted">{permissionLine(settings.agents)} Critical actions always ask. <Button variant="link" onClick={onOpenSettings}>Change in Settings</Button></p>
      <Details>
        <Summary><b>What your computer can do here</b></Summary>
        <Abilities status={status} />
      </Details>
    </section>
  );
}
