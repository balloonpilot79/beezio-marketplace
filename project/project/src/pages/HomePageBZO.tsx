import FrontDoorPage from './FrontDoorPage';
import TownSavingsFallback from '../components/TownSavingsFallback';
import TownHomeShelf from '../components/TownHomeShelf';
import TownHomeProductRail from '../components/TownHomeProductRail';
import TownGiveawayBanner from '../components/TownGiveawayBanner';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import DiscoveryHeader from '../components/DiscoveryHeader';
import TownDiscoveryHeading from '../components/TownDiscoveryHeading';
import TownHomePreview from '../components/TownHomePreview';
import TownLinks from '../components/TownLinks';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { useTownDiscoveryView } from '../lib/townDiscoveryAnalytics';
import { browseShoppingArea, saveShoppingArea } from '../hooks/useShoppingArea';
import { useResolvedShoppingArea } from '../hooks/useResolvedShoppingArea';
import { localFrontDoorCategoryPath, localFrontDoorScopePath } from '../utils/localFrontDoorRouting';
import { findShoppingAreas, getDeviceShoppingArea } from '../utils/homeShoppingArea';
import { resolvePilotTown } from '../utils/pilotTowns';
import type { DirectoryLocation } from '../utils/directoryLocation';
import '../styles/beezio-home.css';

const TownDirectoryPage = lazy(() => import('./TownDirectoryPage'));

export default function HomePageBZO({giveawayEmbed = false}:{giveawayEmbed?:boolean} = {}) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { hash } = useLocation();
  const { user, profile } = useAuth();
  const resolution = useResolvedShoppingArea(params, user ? profile : null);
  const {area:location,approximate}=resolution;
  const showAreaEditor = params.get('changeLocation') === '1';
  function setEditLocation(open: boolean) {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      if (open) next.set('changeLocation','1');
      else { next.delete('changeLocation'); next.delete('localNext'); }
      return next;
    }, { replace: true });
  }
  const [locationError, setLocationError] = useState('');
  const [locationChoices, setLocationChoices] = useState<DirectoryLocation[]>([]);
  const [locationPending, setLocationPending] = useState(false);
  const [makeHome, setMakeHome] = useState(false);
  const locationButton = useRef<HTMLButtonElement>(null);
  const locationInput = useRef<HTMLInputElement>(null);
  const choicesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (showAreaEditor) locationInput.current?.focus();
  }, [showAreaEditor]);

  useEffect(() => {
    if (locationChoices.length > 1) choicesRef.current?.querySelector('button')?.focus();
  }, [locationChoices]);

  const resetLocationLookup = () => {
    setLocationError('');
    setLocationChoices([]);
  };

  const closeAreaEditor = () => {
    setEditLocation(false);
    resetLocationLookup();
    setMakeHome(false);
    if (locationInput.current) locationInput.current.value = '';
    locationButton.current?.focus();
  };

  const applyLocation = (chosenArea: DirectoryLocation) => {
    const next = new URLSearchParams(params);
    next.delete('changeLocation');
    next.set('city', chosenArea.city);
    next.set('state', chosenArea.state);
    if (chosenArea.zip) next.set('zip', chosenArea.zip);
    else next.delete('zip');
    browseShoppingArea(chosenArea);
    if (makeHome) saveShoppingArea(chosenArea);
    const localNext = params.get('localNext');
    const destination = localNext ? localFrontDoorCategoryPath(localNext, chosenArea, params.toString()) : null;
    if (destination) {
      navigate(destination, { replace: true });
    } else {
      next.delete('localNext');
      setParams(next, { replace: true });
    }
    resetLocationLookup();
    setMakeHome(false);
    if (locationInput.current) locationInput.current.value = '';
    locationButton.current?.focus();
  };

  const changeLocation = async (resolveAreas: () => Promise<DirectoryLocation[] | DirectoryLocation | null>, errorMessage: string) => {
    if (locationPending) return;
    setLocationPending(true);
    resetLocationLookup();
    try {
      const result = await resolveAreas();
      const choices = Array.isArray(result) ? result : result ? [result] : [];
      if (choices.length === 1) applyLocation(choices[0]);
      else if (choices.length > 1) setLocationChoices(choices);
      else setLocationError(errorMessage);
    } catch {
      setLocationError('Location lookup is temporarily unavailable. Try entering your city and state.');
    } finally {
      setLocationPending(false);
    }
  };

  const place = location?.city ? `${approximate ? 'Near ' : ''}${location.city}, ${location.state}` : 'Explore your town';
  function toggleLocation() {
    if (locationPending) return;
    if (showAreaEditor) closeAreaEditor();
    else setEditLocation(true);
  }
  const pilot = showAreaEditor || hash === '#site-index' ? undefined : resolvePilotTown(location?.city, location?.state);
  useTownDiscoveryView(pilot || showAreaEditor || location?.state !== 'FL' ? null : location);
  if (pilot) return <Suspense fallback={<p className="p-4" role="status">Loading local highlights…</p>}>
    {approximate && location?.city && <p className="discovery-location-note">Showing results near {location.city}, {location.state}. Change your location anytime.</p>}
    <TownDirectoryPage key={pilot} homeTown={pilot} homeLocation={location || undefined} giveawayEmbed={giveawayEmbed} />
  </Suspense>;
  if (location?.city && location.state && !showAreaEditor && hash !== '#site-index') return <Suspense fallback={<p className="p-4" role="status">Loading local highlights…</p>}>
    {approximate && <p className="discovery-location-note">Showing results near {location.city}, {location.state}. Change your location anytime.</p>}
    <TownDirectoryPage key={location.state + ':' + location.city} homeLocation={location} giveawayEmbed={giveawayEmbed} />
  </Suspense>;
  if (!location?.city && !showAreaEditor && !giveawayEmbed) return <FrontDoorPage resolution={resolution} />;
  return <div className="hm-page discovery-page discovery-town-page main-street-location-page">
    <DiscoveryHeader area={location} showSectionLinks={false}
      locationControl={<button type="button" ref={locationButton} className="discovery-header-area"
        onClick={toggleLocation} aria-expanded={showAreaEditor} aria-controls={showAreaEditor ? 'hm-area-editor' : undefined}
        aria-label={location?.city ? `Change location: ${place}` : 'Choose your town or ZIP'}>
        <MapPin size={16} aria-hidden="true" /><span>{location?.city ? place : 'Choose town or ZIP'}</span>
      </button>} />
    <div className="hm-wrap town-compact-wrap">
      {showAreaEditor && <form id="hm-area-editor" className="hm-area-editor town-location-editor"
            onKeyDown={event => { if (event.key === 'Escape' && !locationPending) closeAreaEditor(); }}
            onSubmit={event => {
              event.preventDefault();
              const value = String(new FormData(event.currentTarget).get('area') || '');
              void changeLocation(() => findShoppingAreas(value), 'No match. Try a city name, ZIP code, or city and state like Ottumwa, IA.');
            }}>
            <label>
              City name, ZIP code, or city and state
              <input ref={locationInput} name="area" maxLength={110} required
                placeholder="Ottumwa, 52501, or Ottumwa, IA" autoComplete="off"
                onChange={resetLocationLookup} disabled={locationPending} />
            </label>
            <button className="bz-button bz-button-gold" type="submit" disabled={locationPending}>Browse</button>
            <button className="hm-device-location" type="button" disabled={locationPending} onClick={closeAreaEditor}>Cancel</button>
            <button className="hm-device-location" type="button" disabled={locationPending}
              onClick={() => void changeLocation(getDeviceShoppingArea, 'Couldn’t find your location. Enter a city name, ZIP code, or city and state instead.')}>
              Use my location
            </button>
            <label className="hm-home-area-choice">
              <input type="checkbox" checked={makeHome} onChange={event => setMakeHome(event.target.checked)} disabled={locationPending} />
              Save as my home location
            </label>
            {locationPending && <p role="status">Finding your area…</p>}
            {locationError && <p role="alert">{locationError}</p>}
            {locationChoices.length > 1 && <div ref={choicesRef} className="w-full space-y-2" role="group" aria-labelledby="hm-city-matches">
              <p id="hm-city-matches" role="status">More than one city matched. Choose yours:</p>
              <ul className="grid max-h-56 gap-1 overflow-y-auto px-1 sm:grid-cols-2">
                {locationChoices.map(choice => <li key={choice.state}>
                  <button type="button" className="w-full rounded border border-slate-300 px-3 text-left hover:bg-amber-50"
                    onClick={() => applyLocation(choice)}>{choice.city}, {choice.state}</button>
                </li>)}
              </ul>
            </div>}
            <a className="w-full text-xs text-slate-600 underline" href="https://www.geonames.org/export/zip/"
              target="_blank" rel="noreferrer">City data: GeoNames</a>
          </form>}
      <TownDiscoveryHeading place={place} changePath="/home?changeLocation=1"
        locationControl={<button className="town-change-link" type="button" onClick={toggleLocation}>Change location</button>} />
      {location?.city && <TownHomePreview key={`${location.state}:${location.city}`} location={location} />}
      {!giveawayEmbed && <TownSavingsFallback area={location} home/>}
      {!giveawayEmbed && <TownHomeProductRail area={location} marketplacePath={localFrontDoorScopePath('nationwide', location, params.toString())} />}
      {!giveawayEmbed && <TownGiveawayBanner area={location}/>}
      <TownHomeShelf area={location} />
      <TownLinks area={location} productRail={giveawayEmbed} />
    </div>
  </div>;
}
