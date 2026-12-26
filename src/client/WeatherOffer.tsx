import { useState } from 'react';
import { roughly, type WeatherChoice } from '../shared/weather.js';
import { Button, Input } from './ui/index.js';
import { api } from './api.js';

interface Props {
  choice: WeatherChoice;
  onChange: (choice: WeatherChoice) => void;
}
type Place = Awaited<ReturnType<typeof api.weatherPlaces>>[number];

/** Where the browser says that the user is. The browser asks them itself. */
const whereAmI = () => new Promise<GeolocationPosition>((resolve, reject) => {
  if ('geolocation' in navigator) navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 15_000, maximumAge: 60 * 60_000 });
  else reject(new Error('This browser cannot tell where you are'));
});

/** Finds the place for the weather: by the browser, or by its name. */
export function PlacePicker({ choice, onChange }: Props) {
  const [name, setName] = useState('');
  const [found, setFound] = useState<Place[]>();
  const [note, setNote] = useState('');
  const locate = () => {
    setNote('The browser asks you now…');
    whereAmI().then(({ coords }) => {
      setNote('');
      // Rounded before it leaves the page. Nobody needs to know the street for the weather.
      onChange({ isOn: true, isAsked: true, lat: roughly(coords.latitude), lon: roughly(coords.longitude) });
    }, () => setNote('The browser did not say where you are. Type a place instead.'));
  };
  const search = () => {
    if (name.trim().length < 2) return;
    setNote('');
    api.weatherPlaces(name.trim()).then((places) => {
      setFound(places);
      if (places.length === 0) setNote('No place with that name.');
    }, () => setNote('Places cannot be searched right now.'));
  };
  return (
    <span className="place-picker">
      <span className="bar">
        <Button type="button" variant="primary" className="small" onClick={locate}>Use my location</Button>
        <Input type="text" value={name} maxLength={80} placeholder="or type a city" aria-label="City for the weather" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }} />
        <Button type="button" variant="outline" className="small" disabled={name.trim().length < 2} onClick={search}>Find</Button>
      </span>
      {found && found.length > 0 && (
        <span className="bar">
          {found.map(({ place, detail, lat, lon }) => <Button type="button" key={`${lat} ${lon} ${detail}`} variant="outline" className="small" onClick={() => { setFound(undefined); onChange({ ...choice, isOn: true, isAsked: true, place, lat, lon }); }}>{place} <span className="muted">{detail}</span></Button>)}
        </span>
      )}
      {note && <span className="small muted" role="status">{note}</span>}
    </span>
  );
}

/** Asks once whether the greeting should show the weather outside. */
export function WeatherOffer({ choice, onChange }: Props) {
  return (
    <div className="install weather-offer" role="group" aria-label="Weather in the greeting">
      <span>
        <b>Shall the greeting show your weather?</b>
        <span className="small muted">With sun, stars, clouds, rain or snow behind it. Only a rough place, about ten kilometres, goes to the weather service Open-Meteo.</span>
      </span>
      <PlacePicker choice={choice} onChange={onChange} />
      <Button type="button" variant="outline" className="small" onClick={() => onChange({ ...choice, isOn: false, isAsked: true })}>No thanks</Button>
    </div>
  );
}
