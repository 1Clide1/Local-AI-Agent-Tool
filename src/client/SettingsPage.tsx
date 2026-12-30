import { useContext, useState } from 'react';
import { Abilities } from './abilities.js';
import { ALLOW_STEPS, formatMinutes } from '../shared/duration.js';
import { toError } from '../shared/errors.js';
import { isLowSpec, isWeak } from '../shared/lowSpec.js';
import { isRamFull } from '../shared/load.js';
import { contextFor, type Feature, type Settings, type Status } from '../shared/types.js';
import { Button, Switch, Select, Slider } from './ui/index.js';
import { AccessField } from './AccessField.js';
import { RecommendField } from './RecommendField.js';
import { PhoneLink } from './PhoneLink.js';
import { AgentsField } from './AgentsField.js';
import { ContextField } from './ContextField.js';
import { DesktopField } from './DesktopField.js';
import { InstallField } from './InstallApp.js';
import { MemoryField } from './MemoryField.js';
import { ModelListField } from './ModelListField.js';
import { ModelSearchField } from './ModelSearchField.js';
import { AnalyticsPage } from './AnalyticsPage.js';
import { ModelStatistics } from './ModelStatistics.js';
import { NotificationField } from './NotificationField.js';
import { RecentModels } from './RecentModels.js';
import { EyesField } from './EyesField.js';
import { PowerField } from './PowerField.js';
import { SetupField } from './Setup.js';
import { SkillsField } from './SkillsField.js';
import { VoiceFields } from './VoiceFields.js';
import { PlacePicker } from './WeatherOffer.js';
import { api } from './api.js';
import { DesignField } from './DesignField.js';
import { deviceName, isOnThisComputer } from './device.js';
import { useRefreshRate } from './frameRate.js';
import { SCHEMES } from './schemes.js';
import { applyScheme, applyTerminal, applyTheme } from './theme.js';

const SECTIONS = [
  { id: 'general', label: 'General' },
  { id: 'chat', label: 'Chat' },
  { id: 'agents', label: 'Agents' },
  { id: 'voice', label: 'Voice' },
  { id: 'models', label: 'Models' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'remote', label: 'Phone and remote' },
] as const;
export type SettingsSection = (typeof SECTIONS)[number]['id'];

const FEATURES: { id: Feature; label: string; detail: string }[] = [
  { id: 'web', label: 'Web access', detail: 'Search, open and save web pages and pictures. Saving still asks where to save.' },
  { id: 'files', label: 'Create and edit files', detail: 'Reading files in the chosen folder stays possible.' },
  { id: 'commands', label: 'Run commands', detail: 'Needed to run code, and to move or delete files.' },
];

interface FieldsProps {
  status: Status;
  settings: Settings;
  save: (change: Partial<Settings>) => void;
  onError: (e: Error) => void;
}

function GeneralFields({ status, settings, save, onPlayIntro, onError }: FieldsProps & { onPlayIntro: () => void }) {
  const monitor = useRefreshRate();
  return (
    <>
      {deviceName() === undefined && <DesignField settings={settings} save={save} />}
      <label className="field">
        <span>
          Theme
          <p className="small muted">Every design comes in dark and light.</p>
        </span>
        <Select value={settings.theme} onChange={(e) => {
          const theme = e.target.value as Settings['theme'];
          applyTheme(theme); // at once, without waiting for the next status
          save({ theme });
        }}>
          <option value="dark">Dark</option>
          <option value="light">Light</option>
        </Select>
      </label>
      <label className="field">
        <span>
          Color scheme
          <p className="small muted">Six named palettes. Main Squeeze keeps the purple dark and light. Each one still has dark and light.</p>
        </span>
        <Select value={settings.colorScheme} onChange={(e) => {
          const colorScheme = e.target.value as Settings['colorScheme'];
          applyScheme(colorScheme);
          save({ colorScheme });
        }}>
          {SCHEMES.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </Select>
      </label>
      {deviceName() !== undefined && (
        <label className="field">
          <span>
            Terminal theme
            <p className="small muted">The whole app looks like a classic terminal, with animations made of text. Goes with dark and light.</p>
          </span>
          <Switch checked={settings.terminalStyle} onChange={(e) => {
            applyTerminal(e.target.checked);
            save({ terminalStyle: e.target.checked });
          }} />
        </label>
      )}
      <label className="field">
        <span>
          Cursor and trail
          <p className="small muted">A cursor of its own with a trail behind the mouse, different in every theme. It rests while the mouse does.</p>
        </span>
        <Switch checked={settings.cursorEffects} onChange={(e) => save({ cursorEffects: e.target.checked })} />
      </label>
      <NotificationField onError={onError} />
      <MemoryField isOn={settings.memory} onChange={(memory) => save({ memory })} onError={onError} />
      <label className="field">
        <span>
          Low-spec mode
          <p className="small muted">
            For computers with little memory and no graphics card: quick small models, fewer tools at once, one agent, and lighter animations. Applies fully the
            next time a model starts.
          </p>
        </span>
        <Select value={settings.lowSpec} onChange={(e) => save({ lowSpec: e.target.value as Settings['lowSpec'] })}>
          <option value="auto">Automatic ({settings.computer && isWeak(settings.computer) ? 'on' : 'off'} for this computer)</option>
          <option value="on">On</option>
          <option value="off">Off</option>
        </Select>
      </label>
      <label className="field">
        <span>
          Welcome animations
          <p className="small muted">Moving pictures behind the greeting.{isRamFull(status) && ` All animations rest while ${status.model.id ?? 'this model'} is loaded, because it needs nearly all of the RAM.`}</p>
        </span>
        <Switch checked={settings.holidayAnimations} onChange={(e) => save({ holidayAnimations: e.target.checked })} />
      </label>
      {settings.holidayAnimations && (
        <label className="field">
          <span>
            Which animation
            <p className="small muted">The new snow stays on the message box. On the start screen it breaks on the model cards and the pieces leave. Move the mouse through it to roll snowballs or to throw it off.</p>
          </span>
          <Select value={settings.welcomeScene} onChange={(e) => save({ welcomeScene: e.target.value as Settings['welcomeScene'] })}>
            <option value="auto">Automatic: holidays, then the weather</option>
            <option value="snow">Snow to play with</option>
            <option value="holiday">Holiday pictures (the original)</option>
            <option value="weather">The weather outside</option>
            <option value="calm">Quiet cubes</option>
          </Select>
        </label>
      )}
      <div className="field stack">
        <span>
          Weather in the greeting
          <p className="small muted">{settings.weather.isOn ? `On${settings.weather.place ? ` for ${settings.weather.place}` : ' for where you are'}. ` : 'Off. '}Only a rough place goes to the weather service. Weather data by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>.</p>
        </span>
        <PlacePicker choice={settings.weather} onChange={(weather) => save({ weather })} />
        {settings.weather.isOn && <Button variant="outline" className="small" onClick={() => save({ weather: { isOn: false, isAsked: true } })}>Turn off and forget the place</Button>}
      </div>
      {settings.holidayAnimations && (
        <label className="field">
          <span>
            Animation speed
            <p className="small muted">{monitor ? `Your screen shows ${monitor} pictures per second. ` : ''}Fewer pictures leave more of the graphics card for the model.</p>
          </span>
          <Select value={settings.animationFps} onChange={(e) => save({ animationFps: Number(e.target.value) })}>
            <option value={30}>30 fps</option>
            <option value={60}>60 fps</option>
            {((monitor ?? 0) > 60 || settings.animationFps === 0) && <option value={0}>Screen ({monitor} fps)</option>}
          </Select>
        </label>
      )}
      <div className="field">
        <span>
          Intro
          <p className="small muted">The logo at the start. Move the mouse or a finger through it.</p>
        </span>
        <Button variant="outline" onClick={onPlayIntro}>Play again</Button>
      </div>
      <InstallField />
      {isOnThisComputer() && <DesktopField onError={onError} />}
    </>
  );
}

function ChatFields({ status, settings, save, onError }: FieldsProps) {
  const can = useContext(Abilities);
  const allowTime = settings.allowMinutes === 0 ? 'Off' : formatMinutes(settings.allowMinutes);
  const model = status.models.find((m) => m.id === ((status.engine === 'chat' ? status.model.id : undefined) ?? settings.lastModel)) ?? status.models[0];
  const pictures = (
    <div className="field">
      <span>
        Pictures and videos
        <p className="small muted">{status.mediaInstalled.image || status.mediaInstalled.video ? 'Switch between Text, Images and Video above the chat.' : 'Download their models in the section Models.'}</p>
      </span>
    </div>
  );
  return (
    <>
      <div className="field stack">
        <label htmlFor="allow-minutes">
          Allow everything, then ask again after: <b>{allowTime}</b>
        </label>
        <Slider
          id="allow-minutes"
          min={0}
          max={ALLOW_STEPS.length - 1}
          step={1}
          value={ALLOW_STEPS.findLastIndex((m) => m <= settings.allowMinutes)}
          aria-valuetext={allowTime}
          onChange={(e) => save({ allowMinutes: ALLOW_STEPS[Number(e.target.value)] })}
        />
        <p className="small muted">
          The chat asks before every action. One yes can cover everything for this long, in every chat. Deleting, overwriting and opening files with
          passwords always ask. Slide to Off to be asked for every action. That also ends a running permission.
        </p>
      </div>
      {FEATURES.map(({ id, label, detail }) => (
        <label className="field" key={id}>
          <span>
            {label}
            <p className="small muted">{detail}</p>
          </span>
          <Select value={settings.features[id]} onChange={(e) => save({ features: { ...settings.features, [id]: e.target.value } })}>
            <option value="ask">Ask first</option>
            <option value="off">Off</option>
          </Select>
        </label>
      ))}
      {!isLowSpec(settings) && pictures}
      <label className="field">
        <span>
          Reason before answering
          <p className="small muted">Better on hard tasks, but answers take longer.{can.agents && ' Also counts for agents.'}</p>
        </span>
        <Switch checked={settings.thinking} onChange={(e) => save({ thinking: e.target.checked })} />
      </label>
      {model && (
        <ContextField key={model.id} model={model} saved={contextFor(model, settings)} onApply={(tokens) => save({ contexts: { ...settings.contexts, [model.id]: tokens } })} />
      )}
      <label className="field">
        <span>
          Links to Google, Bing and Yandex
          <p className="small muted">Searches use DuckDuckGo, Wikipedia and Reddit. This also shows links to open the same search on engines that do not let programs search.</p>
        </span>
        <Switch checked={settings.browserLinks === 'on'} onChange={(e) => save({ browserLinks: e.target.checked ? 'on' : 'off' })} />
      </label>
      {!isLowSpec(settings) && <>
      <label className="field">
        <span>
          Understand my words for pictures
          <p className="small muted">Works out what you mean before a picture or video is made, and asks if something important is open. Takes about 5 seconds. Off uses your words exactly.</p>
        </span>
        <Switch checked={settings.pictures.interpret} onChange={(e) => save({ pictures: { ...settings.pictures, interpret: e.target.checked } })} />
      </label>
      <label className="field">
        <span>
          Ask for reference pictures
          <p className="small muted">The first question for every new picture. You can always attach pictures to your message instead.</p>
        </span>
        <Switch checked={settings.pictures.askReference} onChange={(e) => save({ pictures: { ...settings.pictures, askReference: e.target.checked } })} />
      </label>
      <label className="field">
        <span>
          Ask which picture models to use
          <p className="small muted">With more than one picture model, you tick the ones for each picture. Several work one after the other: each goes on with the picture of the one before.</p>
        </span>
        <Switch checked={settings.pictures.askModels} onChange={(e) => save({ pictures: { ...settings.pictures, askModels: e.target.checked } })} />
      </label>
      <label className="field">
        <span>
          Continue from the last picture
          <p className="small muted">The next picture in a chat starts from the one before, so the same person or scene can stay. This works with every picture model. Off makes each picture from your words alone.</p>
        </span>
        <Switch checked={settings.pictures.continueFromLast} onChange={(e) => save({ pictures: { ...settings.pictures, continueFromLast: e.target.checked } })} />
      </label>
      <label className="field">
        <span>
          Blur 18+ and suggestive pictures
          <p className="small muted">Hides such pictures and videos until you click on them. {settings.blurMature === 'ask' ? 'The app asks once, the first time it matters.' : 'Content with minors or real people is never made, whatever you choose.'}</p>
        </span>
        <Switch checked={settings.blurMature === 'on'} onChange={(e) => save({ blurMature: e.target.checked ? 'on' : 'off' })} />
      </label>
      </>}
      <SkillsField skills={settings.skills} onChange={(skills) => save({ skills })} onError={onError} />
    </>
  );
}

interface Props {
  status: Status;
  section: SettingsSection;
  onSection: (section: SettingsSection) => void;
  onPlayIntro: () => void;
  onError: (e: Error) => void;
}

/** All settings, sorted into sections. A change is saved at once and undone on the page if saving fails. */
export function SettingsPage({ status, section, onSection, onPlayIntro, onError }: Props) {
  const [settings, setSettings] = useState(status.settings);
  const save = (next: Partial<Settings>) => {
    const before = settings;
    setSettings({ ...before, ...next }); // shown at once, undone if saving fails
    api.saveSettings(next).then(setSettings, (e: unknown) => {
      setSettings(before);
      onError(toError(e));
    });
  };
  const fields = { status, settings, save, onError };
  const can = useContext(Abilities);
  const sections = SECTIONS.filter(({ id }) => id !== 'agents' || can.agents);
  return (
    <section className="page">
      <h1>Settings</h1>
      <div className="settings-tabs" role="tablist" aria-label="Sections of the settings">
        {sections.map(({ id, label }) => (
          <Button key={id} role="tab" aria-selected={section === id} className="small" onClick={() => onSection(id)}>{label}</Button>
        ))}
      </div>
      <div role="tabpanel" aria-label={SECTIONS.find((s) => s.id === section)?.label}>
        {section === 'general' && <GeneralFields {...fields} onPlayIntro={onPlayIntro} />}
        {section === 'chat' && <ChatFields {...fields} />}
        {section === 'agents' && can.agents && <AgentsField agents={settings.agents} status={status} isLowSpec={isLowSpec(settings)} onChange={(agents) => save({ agents })} onError={onError} />}
        {section === 'voice' && <VoiceFields status={status} settings={settings} onChange={save} onError={onError} />}
        {section === 'models' && (
          <>
            <RecommendField status={status} onError={onError} />
            <EyesField status={status} onChange={(eyes) => save({ eyes })} />
            <PowerField status={status} isLimited={settings.limitsPower} onChange={(limitsPower) => save({ limitsPower })} />
            <SetupField status={status} onError={onError} />
            <ModelSearchField status={status} onError={onError} />
            <ModelListField status={status} onError={onError} />
            <ModelStatistics status={status} onError={onError} />
            <RecentModels status={status} />
          </>
        )}
        {section === 'analytics' && <AnalyticsPage status={status} onError={onError} />}
        {section === 'remote' && (
          <>
            {deviceName() === undefined && (
              <section className="field stack">
                <span>On your Wi-Fi</span>
                <PhoneLink onError={onError} />
              </section>
            )}
            <AccessField onError={onError} />
          </>
        )}
      </div>
      <p className="small muted">Local AI Agent, version {status.version}</p>
    </section>
  );
}
