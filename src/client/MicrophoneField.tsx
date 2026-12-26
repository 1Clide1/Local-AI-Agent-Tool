import { useCallback, useEffect, useState } from 'react';
import { Button, Select } from './ui/index.js';
import { LevelMeter } from './LevelMeter.js';
import {
  chooseMicrophone, chosenMicrophone, closeMicrophone, explainMicrophoneError, listMicrophones, openMicrophone,
} from './microphone.js';

/** Lets the user pick a microphone and see whether it picks up their voice. */
export function MicrophoneField({ onError }: { onError: (e: Error) => void }) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [chosen, setChosen] = useState(chosenMicrophone);
  const [stream, setStream] = useState<MediaStream>();

  const refresh = useCallback(() => {
    listMicrophones().then(setDevices, onError);
  }, [onError]);
  useEffect(() => {
    refresh();
    navigator.mediaDevices.addEventListener('devicechange', refresh);
    return () => navigator.mediaDevices.removeEventListener('devicechange', refresh);
  }, [refresh]);
  useEffect(() => () => stream && closeMicrophone(stream), [stream]);

  const listen = async () => {
    try {
      setStream(await openMicrophone());
      refresh(); // names are only given out once the microphone is allowed
    } catch (e) {
      setStream(undefined);
      onError(explainMicrophoneError(e as Error));
    }
  };
  const pick = (id: string) => {
    chooseMicrophone(id);
    setChosen(id);
    if (stream) void listen();
  };

  const named = devices.filter((d) => d.label);
  return (
    <div className="field stack">
      <label htmlFor="microphone">Microphone</label>
      <Select id="microphone" value={named.some((d) => d.deviceId === chosen) ? chosen : ''} onChange={(e) => pick(e.target.value)}>
        <option value="">Default of this device</option>
        {named.map((d) => (
          <option key={d.deviceId} value={d.deviceId}>{d.label}</option>
        ))}
      </Select>
      <div className="bar">
        <Button variant="outline" onClick={() => (stream ? setStream(undefined) : void listen())}>
          {stream ? 'Stop test' : 'Test microphone'}
        </Button>
        {stream && <LevelMeter stream={stream} />}
      </div>
      <p className="small muted">
        {stream ? 'Speak now. If the bar moves, the microphone works.' : 'Start a test to see the names of your microphones and whether they hear you.'}
      </p>
    </div>
  );
}
