import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import {
  BIOME_THEMES,
  biomeFeatureStyle,
  BOARD_TWIST_IDS,
  BOARD_TWIST_LABEL,
  BUILDING_STATS,
  isRelicKind,
  MAP_H,
  MAP_W,
  resolveMatchLiveries,
  RESOURCE_LABEL,
  UNIT_STATS,
  type BoardTwist,
  type BuildingKind,
  type GuildLivery,
  type KilnFire,
  type MapId,
  type UnitKind,
} from './sim/defs.ts';
import { AI_TEMPERAMENT_LABEL, Opponent, type AiDifficulty, type AiTemperament } from './sim/ai.ts';
import { Simulation, type Building, type Order } from './sim/sim.ts';
import { loadRegistry } from './assets/registry.ts';
import { loadNative } from './wasm/native.ts';
import { Sfx } from './audio/sfx.ts';
import { Haptics, type HapticReason } from './audio/haptics.ts';
import { DesktopControls } from './input/desktop.ts';
import { pickMap, rayToMap, type PickHit } from './input/pick.ts';
import { LEAN_DRAFTING, LEAN_FLAT } from './input/lean.ts';
import { XrRig } from './input/xr.ts';
import {
  activeProfile,
  dispatchPulses,
  emitAction,
  getControls,
  InputRouter,
  onAction,
  primaryHint,
  type ActionPulse,
  type ContextId,
  type ActionFrame,
  type DeviceSnapshot,
} from './input/index.ts';
import { factionName, factionShort, skinForOwner, weaponVoice, type RivalId } from './theme/frontier.ts';
import { simplifyArc, type MapPoint } from './sim/phase2.ts';
import { DECK_CYCLE, DECK_LABEL, tetherAnchorHit, type DeckFocus } from './sim/phase3.ts';
import { doctrinePowerRadius, doctrinePowerShort } from './sim/phase4.ts';
import { LEAN_UNDER } from './input/lean.ts';
import { Battlefield } from './render/view.ts';
import { Hud, type HudAction } from './ui/hud.ts';
import { buildingRoleCard, featureRoleCard, nodeRoleCard, obeliskRoleCard, unitRoleCard } from './ui/role-hints.ts';
import {
  buildContextCommands,
  resolveHoverIntent,
  type ContextMenuState,
  type HoverIntent,
} from './ui/context-commands.ts';
import type { TrainingSession, HarnessOptions } from './training/session.ts';
import { effectLine } from './training/boosts.ts';
import { sceneMeta, scenesForBuilding } from './training/catalog.ts';
import {
  drillForLandmark,
  fieldDrillMeta,
  isFieldDrillId,
  type FieldDrillTarget,
} from './training/field-catalog.ts';
import { SCENE_EXIT, SCENE_POKE, SCENE_START, SCENE_TOGGLE_EXAMPLE, TRAIN_DRILL } from './input/actions.ts';
import { ControlsMenu } from './ui/controls-menu.ts';
import type { DevToolsMenu, DevMatchOptions, DevSandboxOptions } from './ui/dev-menu.ts';
import { FrontMenu } from './ui/menu.ts';
import { Coach } from './ui/coach.ts';
import { FpsIndicator } from './ui/fps.ts';
import {
  evaluateTrial,
  nextTrial,
  recordTrialClear,
  type CampaignTrial,
} from './sim/campaign.ts';
import {
  circuitProgress,
  dailyMesaPreset,
  loadSettings,
  MAP_PRESETS,
  medalForDrillScore,
  pickRandomMap,
  recordBiomeWin,
  recordDailyWin,
  recordDrillScore,
  saveSettings,
  type GameSettings,
  type MapPreset,
} from './ui/settings.ts';
import type { Gallery } from './gallery/showroom.ts';
import './globals.ts';

const _worldRay = new THREE.Ray();
const _mapRay = new THREE.Ray();
const _proj = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _yaw = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _ear = new THREE.Vector3();
const _earForward = new THREE.Vector3();
const _earUp = new THREE.Vector3();

export async function boot(root: HTMLElement): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.className = 'view';
  root.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor('#12151c', 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.xr.enabled = true;
  renderer.xr.setFramebufferScaleFactor(1);
  renderer.xr.setReferenceSpaceType('local-floor');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#12151c');
  scene.fog = new THREE.Fog('#12151c', 7, 18);
  const hemi = new THREE.HemisphereLight('#d7e6ff', '#6d5a44', 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff3df', 1.55);
  sun.position.set(6, 10, 3);
  scene.add(sun);
  const rim = new THREE.DirectionalLight('#66d8e4', 0.62);
  rim.position.set(-6, 4.5, -3);
  scene.add(rim);
  const applyBiomeAtmosphere = (mapId: MapId | null) => {
    if (!mapId) {
      scene.background = new THREE.Color('#121822');
      scene.fog = new THREE.Fog('#121822', 9, 22);
      hemi.color.set('#d7e6ff');
      hemi.groundColor.set('#6d5a44');
      sun.color.set('#fff3df');
      sun.intensity = 1.55;
      sun.position.set(6, 10, 3);
      rim.color.set('#66d8e4');
      rim.intensity = 0.6;
      rim.position.set(-6, 4.5, -3);
      return;
    }
    const theme = BIOME_THEMES[mapId];
    scene.background = new THREE.Color(theme.bgHex);
    scene.fog = new THREE.Fog(theme.bgHex, 8, 22);
    hemi.color.set(theme.hemiSky);
    hemi.groundColor.set(theme.hemiGround);
    sun.color.set(theme.sunColor);
    sun.intensity = theme.sunIntensity;
    sun.position.set(...theme.sunPos);
    rim.color.set(theme.rimColor);
    rim.intensity = theme.rimIntensity;
    rim.position.set(-theme.sunPos[0], 4.2, -theme.sunPos[2]);
    sfx.setBiome(mapId);
  };
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(5, 48),
    new THREE.MeshStandardMaterial({ color: '#191c22', roughness: 1, metalness: 0 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.name = 'room-floor';
  scene.add(floor);

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.04, 50);
  const hud = new Hud(root);

  const [backend, assets] = await Promise.all([loadNative(), loadRegistry()]);
  let sim = new Simulation(1979);
  let ai = new Opponent();
  const view = new Battlefield(scene, sim, assets);
  view.setGrandGlasswright(circuitProgress().mastered);
  const sfx = new Sfx();
  const desktop = new DesktopControls(canvas, camera);
  const xr = new XrRig(renderer, scene, view.table, hud.vrCanvas);
  const rimMinimap = view.mountRimMinimap(hud.minimapCanvas);
  xr.setMinimapMesh(rimMinimap.mesh);
  const controls = new ControlsMenu(scene, hud.root);
  xr.setMenuMesh(controls.mesh);
  const harness = readHarness();
  let training: TrainingSession | null = null;
  let trainingPromise: Promise<TrainingSession> | null = null;
  const diveVeil = document.createElement('div');
  diveVeil.id = 'dive-veil';
  root.appendChild(diveVeil);
  const triggerDive = () => {
    diveVeil.classList.remove('active');
    void diveVeil.offsetWidth;
    diveVeil.classList.add('active');
  };

  const ensureTraining = async (): Promise<TrainingSession> => {
    if (training) return training;
    if (!trainingPromise) {
      trainingPromise = import('./training/session.ts').then(({ TrainingSession: TrainingClass }) => {
        const instance = new TrainingClass(
          scene,
          renderer,
          camera,
          canvas,
          {
            grab: (m) => sfx.drillGrab(m),
            place: (combo, m) => sfx.drillPlace(combo, m),
            ready: (m) => sfx.drillReady(m),
            miss: (m) => sfx.drillMiss(m),
            done: (m) => sfx.drillDone(m),
            dive: (entering) => {
              sfx.drillDive(entering);
              triggerDive();
            },
            ambience: (kind) => sfx.setWorkshopAmbience(kind),
            haptic: (reason) => {
              session.haptics.pulse(reason);
            },
          },
          harness,
        );
        instance.setBaked((id) => {
          const asset = assets.get(id);
          return asset?.source === 'gltf' ? asset.geometry : null;
        });
        instance.onButtonsChange = (buttons) => xr.setSceneButtons(buttons);
        session.attachTraining(instance);
        instance.onExit = () => {
          hud.setDrill(null);
          hud.setSceneChrome(null);
          if (mode === 'sandbox') {
            applyMode('dev');
            return;
          }
          view.table.visible = true;
          xr.grabEnabled = true;
          xr.panelEnabled = true;
        };
        training = instance;
        return instance;
      });
    }
    return trainingPromise;
  };
  const session = new Match(renderer, camera, sim, ai, view, hud, sfx, desktop, xr, controls, backend, ensureTraining, harness);
  controls.onChange = () => session.refreshHints();
  let settings = loadSettings();
  const syncLiveries = (s: GameSettings) => {
    const [lumen, umbra] = resolveMatchLiveries(s.playerLivery, s.aiTemperament);
    view.setLiveries(lumen, umbra);
    view.setRivalSkin(s.rival === 'aegis' ? 'aegis' : 'varn');
    hud.setLiveries(lumen, umbra);
    session.setLiveries(lumen, umbra);
    session.setRival(s.rival === 'aegis' ? 'aegis' : 'varn');
  };
  const applySettings = (next: GameSettings) => {
    settings = { ...next };
    saveSettings(settings);
    sfx.setOutput(settings.sfxVolume, settings.muted);
    session.haptics.enabled = settings.haptics;
    xr.shoulderRay = settings.shoulderRay;
    session.setDraftingTilt(settings.draftingTilt);
    desktop.panSpeed = settings.cameraSpeed;
    session.pauseMatch = settings.pauseTraining;
    session.setAiTemperament(settings.aiTemperament);
    session.setAiDifficulty(settings.aiDifficulty);
    session.setBoardTwist(settings.boardTwist);
    syncLiveries(settings);
    controls.muted = settings.muted;
    hud.setPause(settings.pauseTraining);
    front.setSettings(settings);
  };
  let gallery: Gallery | null = null;
  let galleryPromise: Promise<Gallery> | null = null;
  const front = new FrontMenu(root, settings);
  scene.add(front.group);
  sfx.setOutput(settings.sfxVolume, settings.muted);
  session.haptics.enabled = settings.haptics;
  xr.shoulderRay = settings.shoulderRay;
  session.setDraftingTilt(settings.draftingTilt);
  xr.onDetent = (hand) => {
    session.haptics.pulse('detent', hand);
  };
  desktop.panSpeed = settings.cameraSpeed;
  session.pauseMatch = settings.pauseTraining;
  session.setAiTemperament(settings.aiTemperament);
  session.setAiDifficulty(settings.aiDifficulty);
  session.setBoardTwist(settings.boardTwist);
  syncLiveries(settings);
  controls.muted = settings.muted;
  controls.onRestart = () => emitAction('match.restart');
  controls.onNextMap = () => emitAction('match.nextMap');
  controls.onToggleMute = () => {
    applySettings({ ...settings, muted: !settings.muted });
    return settings.muted;
  };
  session.onPauseChange = (paused) => {
    applySettings({ ...settings, pauseTraining: paused });
  };
  session.onMapChange = (mapId) => {
    if (mode === 'match') applyBiomeAtmosphere(mapId);
  };
  let devMenu: DevToolsMenu | null = null;
  let devMenuPromise: Promise<DevToolsMenu> | null = null;
  const galleryChrome = document.createElement('div');
  galleryChrome.id = 'gallery-chrome';
  galleryChrome.className = 'gallery-chrome hidden';
  galleryChrome.innerHTML = `<button type="button" id="gallery-menu" data-testid="gallery-menu">Main menu</button><button type="button" id="gallery-dev" data-testid="gallery-dev">Dev tools</button><span class="gallery-hint">Esc · drag copy · wheel zoom · drag space to orbit</span>`;
  root.appendChild(galleryChrome);
  const sandboxChrome = document.createElement('div');
  sandboxChrome.id = 'sandbox-chrome';
  sandboxChrome.className = 'gallery-chrome hidden';
  sandboxChrome.innerHTML = `<button type="button" id="sandbox-dev" data-testid="sandbox-dev">Dev tools</button><button type="button" id="sandbox-menu" data-testid="sandbox-menu">Main menu</button><span class="gallery-hint">Esc · end drill · Enter · start / return</span>`;
  root.appendChild(sandboxChrome);

  type AppMode = 'menu' | 'match' | 'dev' | 'gallery' | 'sandbox';
  const params = new URLSearchParams(location.search);
  const trainParam = params.get('train');
  const devRoute = params.has('dev') || location.hash === '#/dev' || /\/dev(?:\/index\.html)?\/?$/.test(location.pathname);
  let mode: AppMode = params.has('gallery')
    ? 'gallery'
    : devRoute
      ? 'dev'
      : trainParam
        ? 'sandbox'
        : params.has('match') || params.has('harness')
          ? 'match'
          : 'menu';

  const syncChrome = () => {
    const presenting = renderer.xr.isPresenting;
    galleryChrome.classList.toggle('hidden', mode !== 'gallery' || presenting);
    sandboxChrome.classList.toggle('hidden', mode !== 'sandbox' || presenting);
    devMenu?.setVisible(mode === 'dev', presenting);
  };

  const ensureDevMenu = async (): Promise<DevToolsMenu> => {
    if (devMenu) return devMenu;
    if (!devMenuPromise) {
      devMenuPromise = import('./ui/dev-menu.ts').then(({ DevToolsMenu: DevMenuClass }) => {
        const instance = new DevMenuClass(root);
        scene.add(instance.group);
        instance.onBack = () => {
          front.setView('home');
          applyMode('menu');
        };
        instance.onGallery = () => applyMode('gallery');
        instance.onTrain = (sceneId, opts) => {
          void startSandboxDrill(sceneId, opts);
        };
        instance.onMatch = (opts) => {
          session.activeDailyDate = null;
          session.startMatchWith(opts, `Custom #${opts.seed}`);
          applyMode('match');
        };
        instance.setVisible(mode === 'dev', renderer.xr.isPresenting);
        devMenu = instance;
        return instance;
      });
    }
    return devMenuPromise;
  };

  const ensureGallery = async (): Promise<Gallery> => {
    if (gallery) return gallery;
    if (!galleryPromise) {
      galleryPromise = import('./gallery/showroom.ts').then(({ Gallery: GalleryClass }) => {
        const instance = new GalleryClass(scene, assets, canvas, camera);
        instance.onMenu = () => applyMode('menu');
        instance.setVisible(mode === 'gallery');
        gallery = instance;
        return instance;
      });
    }
    return galleryPromise;
  };

  let arSession = false;

  const applyMode = (next: AppMode) => {
    mode = next;
    if (next !== 'match') sfx.setTension(0);
    controls.inMatch = next === 'match';
    const inMatchDrill = next === 'match' && session.drilling;
    view.table.visible = next === 'match' && !session.drilling;
    floor.visible = next !== 'gallery' && (next !== 'match' || renderer.xr.isPresenting);
    hud.root.style.display = next === 'match' || next === 'sandbox' ? '' : 'none';
    hud.setSandbox(next === 'sandbox');
    front.setVisible(next === 'menu');
    if (next === 'gallery' && !gallery) void ensureGallery();
    if (next === 'dev' && !devMenu) void ensureDevMenu();
    gallery?.setVisible(next === 'gallery');
    desktop.enabled = next === 'match' || next === 'sandbox';
    xr.grabEnabled = next === 'match' && !inMatchDrill;
    xr.panelEnabled = next === 'match' && !inMatchDrill;
    syncChrome();
    if (arSession && renderer.xr.isPresenting) {
      scene.background = null;
      scene.fog = null;
      floor.visible = false;
      view.setPassthrough(true);
      renderer.setClearAlpha(0);
    } else if (next === 'match') {
      view.setPassthrough(false);
      renderer.setClearAlpha(1);
      applyBiomeAtmosphere(session.mapId);
    } else if (next === 'gallery') {
      view.setPassthrough(false);
      renderer.setClearAlpha(1);
      applyBiomeAtmosphere(null);
    } else {
      view.setPassthrough(false);
      renderer.setClearAlpha(1);
      scene.background = new THREE.Color('#121822');
      scene.fog = new THREE.Fog('#121822', 8, 22);
    }
    if ((next === 'menu' || next === 'dev') && !renderer.xr.isPresenting) {
      camera.position.set(0, 1.55, 0.55);
      camera.lookAt(0, 1.25, -1.25);
    }
  };

  const startSandboxDrill = async (
    sceneId: string,
    opts: DevSandboxOptions = devMenu?.sandbox ?? { freeplay: false, skipIntro: false },
  ) => {
    const inst = await ensureTraining();
    if (isFieldDrillId(sceneId)) {
      const meta = fieldDrillMeta(sceneId)!;
      inst.enterField(
        {
          drillId: meta.id,
          title: meta.title,
          targetKind: 'feature',
          targetId: 0,
          label: 'Sandbox Field Op',
          x: 20,
          z: 20,
          cooldown: 0,
        },
        session.mapId,
        opts,
      );
    } else {
      const meta = sceneMeta(sceneId);
      const kind = meta?.building ?? 'foundry';
      inst.enter(0, kind, meta ? meta.id : 'any', { ...opts, mapId: session.mapId });
    }
    sfx.resume();
    sfx.select();
    applyMode('sandbox');
  };

  const launchMap = (map: MapPreset) => {
    session.activeDailyDate = null;
    session.startMatchWith({
      seed: map.seed,
      mapId: map.id,
      instantBuild: false,
      revealMap: false,
      pauseAi: false,
    }, map.name);
    applyMode('match');
  };

  const launchDaily = () => {
    const daily = dailyMesaPreset();
    session.activeDailyDate = daily.dateKey;
    session.setAiTemperament(daily.temperament);
    session.setBoardTwist(daily.twist);
    session.startMatchWith({
      seed: daily.seed,
      mapId: daily.map.id,
      instantBuild: false,
      revealMap: false,
      pauseAi: false,
    }, `Daily · ${daily.map.name}`);
    applyMode('match');
  };

  front.onQuickStart = () => {
    session.activeTrial = null;
    launchMap(pickRandomMap());
  };
  front.onDailyMesa = () => {
    session.activeTrial = null;
    launchDaily();
  };
  front.onSelectMap = (map) => {
    session.activeTrial = null;
    launchMap(map);
  };
  front.onStartTrial = (trial) => {
    session.startTrial(trial);
    applyMode('match');
  };
  controls.getSettings = () => settings;
  controls.onSettingsChange = (next) => applySettings(next);
  controls.onOpenDev = () => {
    controls.close();
    applyMode('dev');
  };
  controls.onCloseToFront = () => {
    front.setView('settings');
    front.setVisible(true);
  };
  front.onOpenControls = () => {
    controls.inMatch = false;
    controls.show('controls');
    front.setVisible(false);
  };
  front.onOpenDev = () => applyMode('dev');
  front.onSettingsChange = (next) => applySettings(next);
  controls.onMainMenu = () => {
    front.setView('home');
    applyMode('menu');
  };

  const bindNavButton = (el: Element | null, dest: AppMode, before?: () => void) => {
    el?.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    el?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      before?.();
      applyMode(dest);
    });
  };
  bindNavButton(galleryChrome.querySelector('#gallery-menu'), 'menu');
  bindNavButton(galleryChrome.querySelector('#gallery-dev'), 'dev');
  bindNavButton(sandboxChrome.querySelector('#sandbox-dev'), 'dev', () => training?.exitSandbox());
  bindNavButton(sandboxChrome.querySelector('#sandbox-menu'), 'menu', () => training?.exitSandbox());

  window.addEventListener('keydown', (ev) => {
    if (controls.open && mode !== 'match' && ev.code === 'Escape') {
      ev.preventDefault();
      controls.handleEscape();
      if (!controls.open) front.setVisible(mode === 'menu');
      return;
    }
    if (mode === 'menu' && !controls.open && ev.code === 'Escape' && front.handleEscape()) {
      ev.preventDefault();
      return;
    }
    if ((mode === 'gallery' || mode === 'dev') && ev.code === 'Escape') {
      ev.preventDefault();
      front.setView('home');
      applyMode('menu');
    }
  });
  window.addEventListener('hashchange', () => {
    if (location.hash === '#/dev') applyMode('dev');
  });
  hud.onAction = (id) => {
    if (mode === 'match') emitAction(id);
  };
  hud.onTrain = (sceneId) => {
    if (mode === 'match') session.startTraining(sceneId);
  };
  hud.onTogglePause = () => session.togglePause();
  hud.onSceneStart = () => {
    if ((mode === 'match' && session.drilling) || mode === 'sandbox') emitAction(SCENE_START);
  };
  hud.onSceneExit = () => {
    if ((mode === 'match' && session.drilling) || mode === 'sandbox') emitAction(SCENE_EXIT);
  };
  hud.onCoachSkip = () => session.dismissCoach();
  hud.onCopySeedLink = () => session.copySeedLink();
  hud.onNextTrial = () => {
    const nxt = session.activeTrial ? nextTrial(session.activeTrial.id) : null;
    if (nxt) session.startTrial(nxt);
  };
  hud.onToggleExample = () => {
    if ((mode === 'match' && session.drilling) || mode === 'sandbox') emitAction(SCENE_TOGGLE_EXAMPLE);
  };
  hud.setPause(session.pauseMatch);
  hud.onMinimap = (x, z) => {
    const ctx = session.context();
    if (mode !== 'match' || (ctx !== 'battlefield' && ctx !== 'placement')) return;
    emitAction('camera.focus', { x, z });
  };
  session.refreshHints();
  if (trainParam) {
    await startSandboxDrill(trainParam, {
      freeplay: params.has('freeplay'),
      skipIntro: params.has('skipIntro'),
    });
  } else {
    if (params.has('reveal') || params.has('pauseAi') || params.has('seed') || params.has('map') || params.has('twist')) {
      const seedNum = Number(params.get('seed'));
      const rawMap = params.get('map');
      const validMaps: MapId[] = [
        'shattered-mesa',
        'twin-spires',
        'sun-basin',
        'frost-rift',
        'mirror-atoll',
        'stepped-quarry',
        'sandbox-mesa',
      ];
      const mapId: MapId | undefined = rawMap && validMaps.includes(rawMap as MapId) ? (rawMap as MapId) : undefined;
      const rawTwist = params.get('twist');
      if (rawTwist && BOARD_TWIST_IDS.includes(rawTwist as BoardTwist)) {
        session.setBoardTwist(rawTwist as BoardTwist);
      }
      const preset = mapId ? MAP_PRESETS.find((m) => m.id === mapId) : undefined;
      session.startMatchWith(
        {
          seed: Number.isFinite(seedNum) && seedNum > 0 ? Math.floor(seedNum) : (preset?.seed ?? 1979),
          mapId,
          instantBuild: params.has('instantBuild'),
          revealMap: params.has('reveal'),
          pauseAi: params.has('pauseAi'),
        },
        preset?.name ?? 'Fracture Shard',
      );
    }
    if (params.has('strike')) session.armStrike();
    if (params.has('nick')) session.armNick();
    if (params.has('tunnel')) session.armTunnel();
    if (params.has('paused')) session.holdMatch();
    if (mode === 'gallery') await ensureGallery();
    if (mode === 'dev') await ensureDevMenu();
    applyMode(mode);
  }

  const vrButton = VRButton.createButton(renderer, { optionalFeatures: ['hand-tracking', 'local-floor'] });
  document.body.appendChild(vrButton);
  // Quest 3 / Mixed-Reality Passthrough button (shown automatically when immersive-ar is supported).
  const touchDevice = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  const xrApi = (navigator as Navigator & {
    xr?: {
      isSessionSupported(mode: string): Promise<boolean>;
      requestSession(mode: string, init?: { optionalFeatures?: string[] }): Promise<XRSession>;
    };
  }).xr;
  if (!xrApi) {
    if (touchDevice) vrButton.remove();
  } else {
    if (touchDevice) {
      xrApi.isSessionSupported('immersive-vr').then((ok) => { if (!ok) vrButton.remove(); }, () => vrButton.remove());
    }
    xrApi.isSessionSupported('immersive-ar').then((supported) => {
      if (!supported) return;
      const mrBtn = document.createElement('button');
      mrBtn.type = 'button';
      mrBtn.id = 'MRButton';
      mrBtn.dataset.testid = 'mr-button';
      mrBtn.textContent = 'ENTER MR (PASSTHROUGH)';
      Object.assign(mrBtn.style, {
        position: 'fixed',
        bottom: '20px',
        left: 'calc(50% + 92px)',
        padding: '12px 14px',
        border: '1px solid #7ef0e4',
        borderRadius: '4px',
        background: 'rgba(14, 24, 28, 0.82)',
        color: '#dffbf8',
        font: '600 13px sans-serif',
        cursor: 'pointer',
        zIndex: '999',
      });
      mrBtn.addEventListener('click', async () => {
        if (renderer.xr.isPresenting) {
          await renderer.xr.getSession()?.end();
          return;
        }
        try {
          arSession = true;
          const xrSess = await xrApi.requestSession('immersive-ar', {
            optionalFeatures: ['hand-tracking', 'local-floor'],
          });
          await renderer.xr.setSession(xrSess);
        } catch {
          arSession = false;
        }
      });
      document.body.appendChild(mrBtn);
    }, () => { /* AR unsupported */ });
  }
  const markTouchUi = () => {
    document.documentElement.classList.add('touch-ui');
    hud.setTouch(true);
    session.refreshHints();
  };
  if (window.matchMedia('(pointer: coarse)').matches) markTouchUi();
  desktop.onTouchSeen = markTouchUi;
  // iOS blocks audio until a gesture it counts as activation. pointerdown is not one; touchend and click are.
  const unlockAudio = () => sfx.resume();
  window.addEventListener('touchend', unlockAudio, { passive: true });
  window.addEventListener('click', unlockAudio, { passive: true });
  // Stop Safari's pinch / double-tap page zoom from taking the gesture away from the game.
  for (const name of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(name, (ev) => ev.preventDefault(), { passive: false });
  }
  renderer.xr.addEventListener('sessionstart', () => {
    const sess = renderer.xr.getSession() as (XRSession & { environmentBlendMode?: string }) | null;
    if (sess?.environmentBlendMode === 'alpha-blend' || sess?.environmentBlendMode === 'additive') {
      arSession = true;
    }
    hud.setVr(true);
    view.setVr(true);
    controls.setPresenting(true);
    if (arSession) {
      scene.background = null;
      scene.fog = null;
      floor.visible = false;
      view.setPassthrough(true);
      renderer.setClearAlpha(0);
    } else if (mode === 'match') {
      floor.visible = true;
      view.setPassthrough(false);
    }
    syncChrome();
    sfx.resume();
  });
  renderer.xr.addEventListener('sessionend', () => {
    arSession = false;
    renderer.setClearAlpha(1);
    view.setPassthrough(false);
    floor.visible = mode !== 'gallery' && mode !== 'match';
    if (mode === 'match') applyBiomeAtmosphere(session.mapId);
    else if (mode === 'gallery') applyBiomeAtmosphere(null);
    else {
      scene.background = new THREE.Color('#12151c');
      scene.fog = new THREE.Fog('#12151c', 7, 18);
    }
    hud.setVr(false);
    view.setVr(false);
    controls.setPresenting(false);
    syncChrome();
  });
  window.addEventListener('pointerdown', () => sfx.resume());
  const resizeView = () => {
    if (renderer.xr.isPresenting) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', resizeView);
  // iOS reports the old size at orientationchange and the new one a beat later.
  window.addEventListener('orientationchange', () => { window.setTimeout(resizeView, 250); });
  window.visualViewport?.addEventListener('resize', resizeView);

  // Graceful WebGL context-loss recovery (prevents white/black freeze after Quest/mobile sleep or GPU reset).
  let contextLost = false;
  const ctxBanner = document.createElement('div');
  ctxBanner.id = 'context-lost-banner';
  ctxBanner.style.cssText =
    'position:fixed;inset:0;display:none;place-items:center;background:rgba(12,15,22,0.88);color:#f4efe4;font:600 15px system-ui,sans-serif;z-index:2000;text-align:center;padding:24px;';
  ctxBanner.innerHTML =
    '<div style="padding:20px 26px;border:1px solid #e23b3b;background:#161922;max-width:360px;">Graphics context paused — restoring the Shattered Frontier shard…</div>';
  root.appendChild(ctxBanner);
  canvas.addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault();
    contextLost = true;
    ctxBanner.style.display = 'grid';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    ctxBanner.style.display = 'none';
    resizeView();
    if (mode === 'match') applyBiomeAtmosphere(session.mapId);
    hud.toast('Graphics restored');
  });

  const fps = new FpsIndicator(root, scene);
  view.warmShaders(renderer, camera);

  window.__glassreach = {
    getState: () => {
      if (mode === 'gallery') {
        return gallery
          ? { fps: fps.currentFps, perf: fps.summary, ...gallery.getState(renderer.xr.isPresenting) }
          : { mode: 'loading', fps: fps.currentFps, perf: fps.summary, presenting: renderer.xr.isPresenting };
      }
      if (mode === 'dev') {
        return devMenu
          ? { mode: 'dev', fps: fps.currentFps, perf: fps.summary, presenting: renderer.xr.isPresenting, buttons: devMenu.buttons() }
          : { mode: 'loading', fps: fps.currentFps, perf: fps.summary, presenting: renderer.xr.isPresenting };
      }
      if (mode === 'sandbox') {
        return training
          ? { mode: 'sandbox', fps: fps.currentFps, perf: fps.summary, ...(session.state() as Record<string, unknown>) }
          : { mode: 'loading', fps: fps.currentFps, perf: fps.summary, presenting: renderer.xr.isPresenting };
      }
      if (mode !== 'match') {
        return {
          mode,
          fps: fps.currentFps,
          perf: fps.summary,
          frontView: front.view,
          controlsOpen: controls.open,
          frontButtons: mode === 'menu' && !controls.open ? front.vrButtons() : [],
          menuButtons: mode === 'menu' && controls.open ? controls.centers() : [],
          menu: {
            open: controls.open,
            screen: controls.screen,
            page: controls.page,
            capturing: controls.capturing,
            action: controls.captureAction,
            conflict: controls.conflict ? controls.conflict.others : null,
            message: controls.message,
            editContext: controls.editContext,
          },
          mapName: session.mapName,
          seed: session.seed,
          presenting: renderer.xr.isPresenting,
        };
      }
      return { mode: 'match', fps: fps.currentFps, perf: fps.summary, mapName: session.mapName, seed: session.seed, ...(session.state() as Record<string, unknown>) };
    },
    project: (x: number, y: number, z: number) => session.screenPoint(x, y, z),
    projectWorld: (x: number, y: number, z: number) => session.projectWorld(x, y, z),
    advance: (seconds: number) => session.advance(seconds),
  };

  let prev = -1;
  renderer.setAnimationLoop((time) => {
    if (contextLost) return;
    const dt = prev < 0 ? 0.016 : Math.min(0.05, (time - prev) / 1000);
    prev = time;
    if (mode === 'match') session.frame(dt);
    else if (mode === 'sandbox') session.sandboxFrame(dt);
    else {
      desktop.enabled = false;
      xr.grabEnabled = false;
      xr.panelEnabled = false;
      xr.sample();
      xr.panel.visible = false;
      if (mode === 'menu') {
        if (!renderer.xr.isPresenting) {
          camera.position.set(0, 1.55, 0.55);
          camera.lookAt(0, 1.25, -1.25);
        }
        if (controls.open) {
          controls.draw();
          for (const p of xr.pointers) {
            if (!p.down) continue;
            const id = controls.raycast(p.ray);
            if (id) controls.activate(id);
          }
        } else {
          if (front.root.classList.contains('hidden')) front.setVisible(true);
          front.poke(xr.pointers, xr.indexTips());
        }
      } else if (mode === 'dev') {
        if (!renderer.xr.isPresenting) {
          camera.position.set(0, 1.55, 0.55);
          camera.lookAt(0, 1.25, -1.25);
        }
        devMenu?.poke(xr.pointers);
      } else gallery?.frame(Math.min(0.5, dt), xr, renderer.xr.isPresenting);
    }
    view.setChamberVisible(mode === 'match' && renderer.xr.isPresenting && !training?.active && !arSession && !session.inTrench);
    view.setBackdropVisible((mode === 'match' || mode === 'menu') && !training?.active && !arSession);
    fps.tick(time, renderer);
    renderer.render(scene, camera);
  });
}

class Match {
  selected = new Set<number>();
  build: BuildingKind | null = null;
  targetPower: 'scan' | 'overcharge' | 'patrol' | 'drop' | 'doctrine' | null = null;
  private arcArmed = false;
  private arcStroke: MapPoint[] = [];
  private arcDrawing = false;
  private trenchOn = false;
  get inTrench(): boolean {
    return this.trenchOn;
  }
  private trenchBlend = 0;
  private trenchSaved: {
    yaw: number;
    pitch: number;
    dist: number;
    target: THREE.Vector3;
    tablePos: THREE.Vector3;
    tableQuat: THREE.Quaternion;
    tableScale: number;
  } | null = null;
  private trenchGoal: {
    yaw: number;
    pitch: number;
    dist: number;
    target: THREE.Vector3;
    tablePos: THREE.Vector3;
    tableScale: number;
  } | null = null;
  private leverPull: { hand: number; x0: number } | null = null;
  private stickClickWas = [false, false];
  private pinchDiveWas = false;
  private tetherArmed = false;
  private tetherFrom: { bridgeId: number; end: 'a' | 'b'; x: number; z: number } | null = null;
  private tetherGrip: { hand: number; bridgeId: number; end: 'a' | 'b'; x: number; z: number } | null = null;
  private deckFocus: DeckFocus = 'all';
  private tunnelOnce = false;
  private tunnelRumbleT = 0;
  buildMenuOpen = false;
  hover: PickHit | null = null;
  userPaused = false;
  private lastPickId = -1;
  private lastPickAt = 0;
  private groups: number[][] = [[], [], []];
  private notes: string[] = [];
  private dt = 0.016;
  private modifier = false;
  private pointers: DeviceSnapshot['xr'] = [];
  private readonly grabIds = new Set<number>();
  private readonly scaleIds = new Set<number>();
  private readonly router = new InputRouter();
  private readonly marquee: THREE.LineLoop;
  private training: TrainingSession | null = null;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly camera: THREE.PerspectiveCamera,
    public sim: Simulation,
    public ai: Opponent,
    private readonly view: Battlefield,
    private readonly hud: Hud,
    private readonly sfx: Sfx,
    private readonly desktop: DesktopControls,
    private readonly xr: XrRig,
    private readonly menu: ControlsMenu,
    private readonly backend: string,
    private readonly loadTraining: () => Promise<TrainingSession>,
    private readonly harness: HarnessOptions,
  ) {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(),
    ]);
    this.marquee = new THREE.LineLoop(geo, new THREE.LineBasicMaterial({ color: 0xf0c27a }));
    this.marquee.visible = false;
    this.marquee.frustumCulled = false;
    this.view.mapRoot.add(this.marquee);
    this.pauseMatch = readPause();
    this.bindActions();
    this.haptics = new Haptics(() => this.renderer.xr.getSession() ?? null);
    this.coach = new Coach();
    this.syncCoach();
  }

  private hoveredFieldTarget: FieldDrillTarget | null = null;
  private hoveredFieldDecay = 0;
  private hoveredHallId: number | null = null;
  private hoveredHallDecay = 0;

  attachTraining(training: TrainingSession): void {
    this.training = training;
    training.onGrantField = (target, score) => {
      const res = this.sim.applyFieldDrill(0, target.drillId, target.targetKind, target.targetId, target.x, target.z, score);
      if (res.ok) {
        this.note(res.effect);
        this.view.addWave(target.x, target.z, 1.45, '#6fe6dc', 0.36);
        this.view.addCallout(target.x, target.z, res.tier === 'beacon' ? 'FIELD OP++' : 'FIELD OP!', '#ffe066');
        this.sfx.ready();
      }
      return { effect: res.effect, tier: res.tier };
    };
    training.onGrant = (buildingId, score, sceneId) => {
      const grant = this.sim.applyTrainingBoost(buildingId, score, sceneId);
      const prevBest = recordDrillScore(sceneId, score);
      const medal = medalForDrillScore(score);
      if (medal !== 'none' && prevBest.best === score) {
        this.note(`New ${medal.toUpperCase()} medal on drill (${score} pts)!`);
      }
      if (grant.ok && grant.magnitude > 0) {
        const b = this.sim.buildingById(buildingId);
        if (b) {
          const stat = BUILDING_STATS[b.kind];
          const bx = b.cx + stat.w / 2;
          const bz = b.cz + stat.h / 2;
          const tierColor =
            grant.tier === 'beacon'
              ? '#7dff9b'
              : grant.tier === 'flare'
                ? '#ffe066'
                : grant.tier === 'glow'
                  ? '#7ef0e4'
                  : '#f0c27a';
          this.view.addWave(bx, bz, 3.8, tierColor, 0.65);
          this.view.addWave(bx, bz, 2.0, '#ffffff', 0.4);
          this.view.addBurst(bx, bz, 18, tierColor, 3.2, 1.15);
          this.view.addCallout(
            bx,
            bz,
            `${grant.tier.toUpperCase()} +${Math.round(grant.magnitude * 100)}%!`,
            tierColor,
          );
        }
      }
      return { effect: grant.effect, tier: grant.tier };
    };
  }

  readonly coach!: Coach;

  readonly haptics!: Haptics;

  pauseMatch = true;
  mapName = 'Fracture Shard';
  mapId: MapId = 'shattered-mesa';
  seed = 1979;
  activeDailyDate: string | null = null;
  activeTrial: CampaignTrial | null = null;
  private trialLatched = new Set<string>();
  onPauseChange?: (paused: boolean) => void;
  onMapChange?: (mapId: MapId) => void;
  private pauseAi = false;
  private revealMap = false;
  private strikeOnce = false;
  private nickOnce = false;
  private lastCombatTagAt = -10;
  private lookHint = 'L';
  private lastToast = '';

  get drilling(): boolean {
    return !!this.training?.active;
  }

  context(): ContextId {
    if (this.training?.active) return 'scene';
    if (this.menu.open || (this.sim.winner !== null && !this.hud.isInspecting)) return 'menu';
    if (this.build || this.targetPower) return 'placement';
    return 'battlefield';
  }

  copySeedLink(): void {
    const url = new URL(location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('match', '1');
    url.searchParams.set('map', this.mapId);
    url.searchParams.set('seed', String(this.seed));
    if (this.boardTwist !== 'classic') url.searchParams.set('twist', this.boardTwist);
    const link = url.toString();
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(link).then(
        () => this.note('Shareable mesa link copied to clipboard'),
        () => this.note(link),
      );
    } else {
      this.note(link);
    }
  }

  refreshHints(): void {
    const profile = activeProfile();
    const hints: Partial<Record<HudAction, string>> = {};
    const menu = this.currentContextMenu();
    for (const slot of menu.slots) {
      const bound = primaryHint(profile, 'battlefield', slot.id);
      if (bound) hints[slot.id] = bound;
    }
    this.hud.setHints(hints);
    this.lookHint = primaryHint(profile, 'battlefield', 'alert.look') || 'L';
  }

  /** Next sim step damages the Lumen Foundry as if Umbra had struck it. */
  armStrike(): void {
    this.strikeOnce = true;
  }

  /** Next sim step nicks one Lumen Courier, for the wound proof. */
  armNick(): void {
    this.nickOnce = true;
  }

  /** Harness/proof hook: spawns a deterministic subterranean Brood tunnel near the player side. */
  armTunnel(): void {
    this.tunnelOnce = true;
  }

  private currentContextMenu(): ContextMenuState {
    return buildContextCommands(this.sim, this.selected, this.buildMenuOpen, this.build, this.targetPower);
  }

  private groupSizes(): [number, number, number] {
    return [
      this.groups[0].filter((id) => this.alive(id)).length,
      this.groups[1].filter((id) => this.alive(id)).length,
      this.groups[2].filter((id) => this.alive(id)).length,
    ];
  }

  private aiTemperament: AiTemperament = 'balanced';
  private rival: RivalId = 'varn';
  private aiDifficulty: AiDifficulty = 'casual';
  private boardTwist: BoardTwist = 'classic';
  private draftingTilt = false;
  private liveries: [GuildLivery, GuildLivery] = resolveMatchLiveries('sunburst', 'balanced');

  setDraftingTilt(on: boolean): void {
    const changed = this.draftingTilt !== on;
    this.draftingTilt = on;
    if (changed) this.view.setLean(this.restingLean());
  }

  /** Freeze the match before the first tick. Orders still apply; the sim does not step. */
  holdMatch(): void {
    this.userPaused = true;
    this.hud.setMatchPaused(true);
  }

  private restingLean(): number {
    return this.draftingTilt ? LEAN_DRAFTING[0] : 0;
  }

  setBoardTwist(next: BoardTwist): void {
    this.boardTwist = next;
  }

  setLiveries(lumen: GuildLivery, umbra: GuildLivery): void {
    this.liveries = [lumen, umbra];
  }

  setRival(next: RivalId): void {
    this.rival = next;
    this.sim.rival = next;
    this.view.setRivalSkin(next === 'aegis' ? 'aegis' : 'varn');
  }

  setAiTemperament(next: AiTemperament): void {
    this.aiTemperament = next;
    this.ai.setTemperament(next);
  }

  setAiDifficulty(next: AiDifficulty): void {
    this.aiDifficulty = next;
    this.ai.setDifficulty(next);
  }

  startMatchWith(opts: DevMatchOptions, mapName = 'Fracture Shard'): void {
    this.mapName = mapName;
    this.mapId = opts.mapId ?? 'shattered-mesa';
    this.seed = opts.seed;
    this.harness.instantBuild = opts.instantBuild;
    this.pauseAi = opts.pauseAi;
    this.sim.pauseTunnels = opts.pauseAi;
    this.revealMap = opts.revealMap;
    this.restart(opts.seed, this.mapId);
    if (!this.activeTrial) {
      this.hud.setTrial(null);
      this.hud.setNextTrial(null);
    }
  }

  startTrial(trial: CampaignTrial): void {
    this.activeDailyDate = null;
    this.activeTrial = trial;
    this.trialLatched.clear();
    this.rival = trial.rival;
    this.ai.setDifficulty(trial.aiDifficulty);
    this.ai.setTemperament(trial.aiTemperament);
    this.hud.setNextTrial(nextTrial(trial.id)?.title ?? null);
    this.startMatchWith(
      {
        seed: trial.seed,
        mapId: trial.mapId,
        instantBuild: false,
        revealMap: false,
        pauseAi: false,
      },
      trial.title,
    );
    if (trial.startShard && this.sim.players[0].shard < trial.startShard) {
      this.sim.players[0].shard = trial.startShard;
    }
    this.note(`${trial.title} — ${trial.blurb}`);
  }

  sandboxFrame(dt: number): void {
    this.dt = dt;
    const presenting = this.renderer.xr.isPresenting;
    const profile = activeProfile();
    this.xr.grabEnabled = false;
    this.xr.panelEnabled = false;
    this.xr.panel.visible = false;
    this.desktop.touchDragMode = 'mouse';
    const sampled = this.desktop.sample();
    this.desktop.takeTouchCamera();
    const snapshot: DeviceSnapshot = { presenting, ...sampled, xr: this.xr.sample() };
    this.pointers = snapshot.xr;
    const actionFrame = this.router.update(snapshot, profile, 'scene');
    dispatchPulses(actionFrame.holding);
    dispatchPulses(actionFrame.pulses);
    this.hud.marquee(null);
    this.hud.setCoach(null);
    this.marquee.visible = false;
    if (!this.training) return;
    this.training.update(dt, actionFrame, snapshot);
    const drill = this.training.view();
    const clock = this.training.isFreeplay ? '∞' : drill ? `${Math.ceil(drill.remaining)}s` : '';
    this.hud.setDrill(drill ? `${clock} · score ${drill.score} · ${drill.instruction}` : null);
    this.hud.setSceneChrome(drill ? { phase: drill.phase, showExample: drill.showExample } : null);
  }

  frame(dt: number): void {
    this.dt = dt;
    const presenting = this.renderer.xr.isPresenting;
    const profile = activeProfile();
    this.xr.setWrist(profile.wrist);
    const inDrill = !!this.training?.active;
    this.view.table.visible = !inDrill;
    this.xr.grabEnabled = !inDrill;
    this.xr.panelEnabled = !inDrill;
    // Training scenes need real drags (grab props); the battlefield uses a finger drag for the camera.
    this.desktop.touchDragMode = inDrill || this.arcArmed ? 'mouse' : 'camera';
    const sampled = this.desktop.sample();
    this.applyTouchCamera(presenting);
    const snapshot: DeviceSnapshot = { presenting, ...sampled, xr: this.xr.sample() };
    this.pointers = snapshot.xr;
    this.tickPhase2Input(snapshot);
    let actionFrame: ActionFrame | null = null;
    if (this.menu.capturing) {
      this.capture(snapshot);
      this.xr.applyGrab([], []);
      this.hud.marquee(null);
      this.marquee.visible = false;
    } else {
      actionFrame = this.router.update(snapshot, profile, this.context());
      this.modifier = false;
      this.grabIds.clear();
      this.scaleIds.clear();
      dispatchPulses(actionFrame.holding);
      if (this.sim.winner !== null && !this.menu.open) {
        // Keep the frozen final battle diorama grabbable & inspectable in VR on victory/defeat.
        const postGrabs = snapshot.xr.filter((h) => h.grip || h.fist).map((h) => h.index);
        this.xr.applyGrab(postGrabs, postGrabs);
      } else {
        this.xr.applyGrab([...this.grabIds], [...this.scaleIds]);
      }
      dispatchPulses(actionFrame.pulses);
      this.hud.marquee(this.context() === 'menu' || inDrill ? null : actionFrame.marquee);
      this.previewBox(actionFrame);
    }
    if (inDrill && actionFrame && this.training) {
      this.training.update(dt, actionFrame, snapshot);
      if (!this.pauseMatch && this.sim.winner === null) this.stepSim(dt);
      const drill = this.training.view();
      this.hud.setDrill(drill ? `${Math.ceil(drill.remaining)}s · score ${drill.score} · ${drill.instruction}` : null);
      this.hud.setSceneChrome(drill ? { phase: drill.phase, showExample: drill.showExample } : null);
      this.view.update(dt, this.selected, this.camera);
      this.syncCoach();
      this.hud.update(this.sim, this.selected, this.backend, false);
      return;
    }
    this.hud.setDrill(null);
    this.hud.setSceneChrome(null);
    if (!presenting) this.desktop.updateCamera();
    this.placeEars();
    const menuOpen = this.menu.open;
    const commandHover = this.hasSelectedUnit() && !this.build;
    this.hover = menuOpen
      ? null
      : presenting
        ? this.xrHover(snapshot, commandHover)
        : this.desktopHover(commandHover);
    this.updateGhost();
    this.updateBeaconPreview();
    this.updateTetherPreview();
    this.tickTunnelHaptics(dt);
    this.collectArcStroke();
    this.updateTrench(dt);
    if (this.sim.winner === null && !menuOpen && !this.userPaused) this.stepSim(dt);
    const hoverIntent: HoverIntent | null =
      menuOpen || inDrill || !this.hover
        ? null
        : resolveHoverIntent(this.sim, this.selected, this.hover, this.build, this.targetPower);
    const snapRadius =
      !this.hover
        ? 0.7
        : this.hover.kind === 'building'
          ? 2.1
          : this.hover.kind === 'node'
            ? 1.55
            : this.hover.kind === 'feature'
              ? 1.15
              : this.hover.kind === 'unit'
                ? 0.95
                : 0.65;
    this.view.setHoverEntity(
      this.hover && (this.hover.kind === 'unit' || this.hover.kind === 'building') ? this.hover.id : null,
    );
    this.updateHoverReadout(menuOpen || inDrill);
    this.view.showCursor(
      this.hover?.x ?? 0,
      this.hover?.z ?? 0,
      hoverIntent && this.hover && !this.build ? hoverIntent.tone : null,
      snapRadius,
    );
    const selIds = this.playerUnits();
    if (selIds.length > 0 && hoverIntent && this.hover && !this.build && !menuOpen && !inDrill) {
      let sx = 0;
      let sz = 0;
      let n = 0;
      for (const id of selIds) {
        const u = this.sim.unitById(id);
        if (u?.alive) {
          sx += u.x;
          sz += u.z;
          n++;
        }
      }
      if (n > 0) this.view.showDropArc(sx / n, sz / n, this.hover.x, this.hover.z, hoverIntent.tone);
      else this.view.showDropArc(0, 0, 0, 0, null);
    } else {
      this.view.showDropArc(0, 0, 0, 0, null);
    }
    this.view.update(dt, this.selected, this.camera);
    const flares = this.view.contacts();
    const foundry = this.sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'foundry');
    const foundrySiege = !!foundry && foundry.hp < BUILDING_STATS.foundry.hp * 0.55;
    const tension =
      this.sim.winner !== null || this.userPaused
        ? 0
        : foundrySiege || this.sim.obelisk.contested
          ? 1
          : flares.length > 0
            ? 0.72
            : 0;
    this.sfx.setTension(tension);
    this.sfx.tick(dt);
    const latest = flares.reduce<{ x: number; z: number; life: number } | null>((best, flare) => (!best || flare.life > best.life ? flare : best), null);
    this.hud.setContact(flares.length > 0, this.lookHint, latest);
    const contextView = {
      menu: this.currentContextMenu(),
      groups: this.groupSizes(),
      hoverIntent,
    };
    this.syncCoach();
    if (this.activeTrial) {
      const states = evaluateTrial(this.activeTrial, this.sim, this.trialLatched);
      for (const s of states) {
        if (s.newlyDone) {
          this.note(`✓ Objective complete: ${s.label}`);
          this.sfx.ready();
        }
      }
      this.hud.setTrial({ title: this.activeTrial.title, objectives: states });
    } else {
      this.hud.setTrial(null);
    }
    this.hud.setDoctrinePowerLabel(doctrinePowerShort(this.sim.kilnOf(0)));
    const fieldTarget = this.refreshFieldTarget(dt, presenting);
    const pointedHall = this.refreshPointedHall(dt, presenting);
    this.view.showFieldTarget(fieldTarget);
    const wristDirty = this.hud.update(this.sim, this.selected, this.backend, presenting, this.xr.hoverWrist, contextView, fieldTarget, pointedHall);
    if (this.menu.open) this.menu.draw();
    if (wristDirty) this.xr.texture.needsUpdate = true;
    if (presenting && this.hud.minimapDirty) this.view.markRimMinimapDirty();
  }

  state(): unknown {
    this.view.table.updateMatrixWorld(true);
    const profile = activeProfile();
    const store = getControls();
    const drill = this.training?.view() ?? null;
    const phase = this.training?.phase;
    const trainingPhase =
      phase === 'play'
        ? 'training'
        : phase === 'intro'
          ? 'intro'
          : phase === 'results'
            ? 'results'
            : 'table';
    return {
      ready: true,
      trainingPhase,
      pauseMatch: this.pauseMatch,
      simTime: this.sim.time,
      mapId: this.sim.map.mapId,
      focusTargetId: this.sim.focusTargetId(0),
      lastToast: this.lastToast,
      selection: [...this.selected],
      orders: this.sim.units.filter((unit) => unit.alive).map((unit) => ({
        id: unit.id,
        kind: unit.kind,
        owner: unit.owner,
        x: unit.x,
        z: unit.z,
        hold: unit.hold,
        hp: unit.hp,
        hpMax: unit.hpMax,
        order: publicOrder(unit.order),
        screen: this.screenOf(unit.x, this.sim.sampleHeight(unit.x, unit.z) + 0.4, unit.z),
      })),
      buildings: this.sim.buildings.filter((building) => building.alive).map((building) => {
        const stat = BUILDING_STATS[building.kind];
        const y = this.sim.sampleHeight(building.cx + stat.w / 2, building.cz + stat.h / 2) + 1.1;
        const world = this.view.worldPoint(building.cx + stat.w / 2, y, building.cz + stat.h / 2);
        return {
          id: building.id,
          kind: building.kind,
          owner: building.owner,
          cx: building.cx,
          cz: building.cz,
          buildLeft: building.buildLeft,
          finished: building.buildLeft <= 0,
          hp: building.hp,
          queue: building.queue.map((item) => item.kind),
          queueLeft: building.queue.map((item) => item.left),
          world: { x: world.x, y: world.y, z: world.z },
          screen: this.screenOf(building.cx + stat.w / 2, 1, building.cz + stat.h / 2),
          boostMag: building.boostMag,
          boostLeft: building.boostLeft,
          stacks: building.boostStacks,
          cooldown: building.boostCooldown,
        };
      }),
      nodes: this.sim.nodes
        .filter((node) => node.amount > 0 && this.sim.footprintExplored(0, node.cx, node.cz, 2, 2))
        .map((node) => {
          const y = this.sim.sampleHeight(node.cx + 1, node.cz + 1) + 0.45;
          return {
            id: node.id,
            kind: node.kind,
            cx: node.cx,
            cz: node.cz,
            amount: node.amount,
            screen: this.screenOf(node.cx + 1, y, node.cz + 1),
          };
        }),
      pads: this.harness.enabled ? this.padViews() : [],
      training: drill,
      hands: this.training ? this.training.hands() : [],
      boosts: this.sim.buildings
        .filter((b) => b.alive && b.owner === 0 && (b.boostLeft > 0 || b.boostCooldown > 0 || b.boostMag > 0))
        .map((b) => ({
          buildingId: b.id,
          kind: b.kind,
          magnitude: b.boostMag,
          remaining: b.boostLeft,
          stacks: b.boostStacks,
          cooldown: b.boostCooldown,
          effect: effectLine(b.kind, b.boostMag, b.boostStacks),
          sceneId: b.boostScene,
          tier: b.boostMag <= 0 ? 'none' : b.boostMag < 0.1 ? 'glint' : b.boostMag < 0.16 ? 'glow' : b.boostMag < 0.23 ? 'flare' : 'beacon',
        })),
      groups: this.groups.map((group) => [...group]),
      table: {
        position: this.view.table.position.toArray(),
        quaternion: this.view.table.quaternion.toArray(),
        scale: this.view.table.scale.toArray(),
        lean: this.view.leanAngle,
      },
      camera: {
        target: this.desktop.target.toArray(),
        yaw: this.desktop.yaw,
        pitch: this.desktop.pitch,
        dist: this.desktop.dist,
      },
      resources: {
        shard: this.sim.players[0].shard,
        flux: this.sim.players[0].flux,
        cinder: this.sim.players[0].cinder,
        prism: this.sim.players[0].prism,
        geode: this.sim.players[0].geode,
        crewUsed: this.sim.crewUsed(0),
        crewMax: this.sim.crewMax(0),
      },
      kiln: this.sim.kilnOf(0),
      dropCooldown: this.sim.dropCooldown[0],
      pendingDrops: this.sim.pendingDrops.map((drop) => ({ x: drop.x, z: drop.z, left: drop.left })),
      trench: this.trenchOn,
      trenchBlend: this.trenchBlend,
      beaconArmed: this.targetPower === 'drop',
      doctrinePowerCooldown: this.sim.doctrinePowerCooldown[0],
      doctrinePowerArmed: this.targetPower === 'doctrine',
      doctrinePowersCast: this.sim.stats.doctrinePowersCast[0],
      aegisDomes: this.sim.aegisDomes.map((d) => ({ owner: d.owner, x: d.x, z: d.z, left: d.left, radius: d.radius })),
      arcArmed: this.arcArmed,
      arcStroke: this.arcStroke.map((point) => ({ x: point.x, z: point.z })),
      tetherArmed: this.tetherArmed,
      tetherFrom: this.tetherFrom ? { ...this.tetherFrom } : null,
      deckFocus: this.deckFocus,
      tethers: this.sim.tethers.map((bridge) => {
        const ya = this.sim.sampleHeight(bridge.ax, bridge.az) + 0.6;
        const yb = this.sim.sampleHeight(bridge.bx, bridge.bz) + 0.6;
        const wa = this.view.worldPoint(bridge.ax, ya, bridge.az);
        const wb = this.view.worldPoint(bridge.bx, yb, bridge.bz);
        return {
          id: bridge.id,
          ax: bridge.ax,
          az: bridge.az,
          bx: bridge.bx,
          bz: bridge.bz,
          linked: bridge.linked,
          owner: bridge.owner,
          screenA: this.screenOf(bridge.ax, ya, bridge.az),
          screenB: this.screenOf(bridge.bx, yb, bridge.bz),
          worldA: { x: wa.x, y: wa.y, z: wa.z },
          worldB: { x: wb.x, y: wb.y, z: wb.z },
        };
      }),
      tunnels: this.sim.tunnels.map((t) => ({
        id: t.id,
        x: t.x,
        z: t.z,
        targetX: t.targetX,
        targetZ: t.targetZ,
        progress: t.progress,
        active: t.active,
      })),
      profile: { id: profile.id, name: profile.name, wrist: profile.wrist },
      profiles: store.profiles.map((item) => ({ id: item.id, name: item.name, wrist: item.wrist })),
      context: this.context(),
      bindings: profile.layers,
      build: this.build,
      buildMenu: this.buildMenuOpen,
      slots: this.currentContextMenu().slots.map((slot) => ({
        id: slot.id,
        key: slot.key,
        label: slot.label,
        sub: slot.sub,
        why: slot.why ?? '',
        enabled: slot.enabled,
        warn: !!slot.warn,
      })),
      toast: this.hud.toastText || null,
      toasts: [...this.notes],
      alerts: this.view.contacts(),
      cracks: this.view.crackCount(),
      cracksAt: this.view.crackSites(),
      motes: this.view.moteCount(),
      haptics: { enabled: this.haptics.enabled, count: this.haptics.count, last: this.haptics.last },
      hear: this.sfx.heard,
      env: this.view.envDebug(),
      fieldTarget: this.activeFieldTarget(),
      features: this.sim.features.map((f) => {
        const fx = f.cx + 0.5;
        const fz = f.cz + 0.5;
        const fy = this.sim.sampleHeight(fx, fz) + 0.5;
        return {
          id: f.id,
          kind: f.kind,
          cx: f.cx,
          cz: f.cz,
          active: f.active,
          world: this.view.worldPoint(fx, fy, fz),
          screen: this.screenOf(fx, fy, fz),
        };
      }),
      coach: { step: this.coach.step, active: this.coach.active, text: this.coach.active ? this.coach.text : '' },
      menu: {
        open: this.menu.open,
        screen: this.menu.screen,
        page: this.menu.page,
        capturing: this.menu.capturing,
        action: this.menu.captureAction,
        conflict: this.menu.conflict ? this.menu.conflict.others : null,
        message: this.menu.message,
        editContext: this.menu.editContext,
      },
      presenting: this.renderer.xr.isPresenting,
      pointers: this.pointers.map((pointer) => ({
        hand: pointer.hand,
        index: pointer.index,
        trigger: pointer.trigger,
        primary: pointer.primary,
        secondary: pointer.secondary,
        grip: pointer.grip,
        pinch: pointer.pinch,
        fist: pointer.fist,
        rayOrigin: pointer.rayOrigin,
        rayDir: pointer.rayDir,
      })),
      winner: this.sim.winner,
      wristButtons: this.renderer.xr.isPresenting && !this.training?.active
        ? this.xr.wristCenters(
            [...this.hud.wristButtons, ...this.hud.trainButtons].map((button) => ({ ...button })),
            this.hud.vrCanvas.width,
            this.hud.vrCanvas.height,
          )
        : [],
      wristPanelDepthTest: (this.xr.panel.material as THREE.MeshBasicMaterial).depthTest,
      wristPanelRenderOrder: this.xr.panel.renderOrder,
      wristHover: this.xr.hoverWrist,
      menuButtons: this.menu.centers(),
    };
  }

  private bindActions(): void {
    const play = (id: string, run: (pulse: ActionPulse) => void) => onAction(id, (pulse) => {
      if (this.context() === 'menu' || this.context() === 'scene') return;
      run(pulse);
    });
    play('select', (pulse) => this.selectAt(pulse, false));
    play('select.add', (pulse) => this.selectAt(pulse, true));
    play('select.clear', () => this.selected.clear());
    play('select.box', (pulse) => {
      if (this.finishArcDraw()) return;
      this.boxAt(pulse, this.modifier);
    });
    play('select.box.add', (pulse) => {
      if (this.finishArcDraw()) return;
      this.boxAt(pulse, true);
    });
    play('select.modifier', () => { this.modifier = true; });
    play('command', (pulse) => {
      if (this.arcArmed || this.arcDrawing) {
        this.finishArcDraw();
        return;
      }
      if (!this.grabbed(pulse)) this.issue(this.pick(pulse, true), pulse.hand);
    });
    play('pointer.use', (pulse) => {
      if (this.targetPower === 'drop') {
        const hit = this.pick(pulse, false);
        if (hit) this.castDropAt(hit.x, hit.z);
        return;
      }
      if (this.targetPower === 'doctrine') {
        const hit = this.pick(pulse, false);
        if (hit) this.castDoctrineAt(hit.x, hit.z);
        return;
      }
      this.pointerUse(pulse);
    });
    for (let index = 0; index < 5; index++) {
      play(`slot.${index + 1}`, () => this.triggerSlot(index));
    }
    play('build.menu', () => this.toggleBuildMenu());
    play('order.stop', () => { this.sim.stop(0, this.playerUnits()); this.sfx.command(); this.feel('command'); });
    play('order.hold', () => { this.sim.hold(0, this.playerUnits()); this.sfx.command(); this.feel('command'); });
    play('order.patrol', () => this.triggerPatrolOrder());
    play('match.pause', () => this.toggleUserPause());
    play('order.gather', () => this.orderGatherNearest());
    play('order.return', () => this.orderReturnCargo());
    play('order.engage', () => this.orderEngage());
    play('order.focus', () => this.orderFocus());
    play('order.retreat', () => this.orderRetreat());
    play('order.assistSelected', () => this.orderAssistSelected());
    play('order.callIdle', () => this.orderCallIdle());
    play('build.armory', () => this.toggleBuild('armory'));
    play('build.waystation', () => this.toggleBuild('waystation'));
    play('build.spire', () => this.toggleBuild('spire'));
    play('build.confirm', (pulse) => this.confirmBuild(pulse));
    play('build.cancel', () => this.cancelBuild());
    play('train.courier', () => this.train('courier'));
    play('train.dart', () => this.train('dart'));
    play('train.rampart', () => this.train('rampart'));
    play('train.prism', () => this.train('prism'));
    play('train.bastion', () => this.train('bastion'));
    play('kiln.lance', () => this.chooseKiln('lance'));
    play('kiln.plate', () => this.chooseKiln('plate'));
    play(TRAIN_DRILL, () => this.startTraining('any'));
    play('select.foundry', () => this.selectByHall('foundry'));
    play('select.armory', () => this.selectByHall('armory'));
    play('select.idle', () => this.selectCouriers(true));
    play('select.combat', () => this.selectCombat());
    play('select.couriers', () => this.selectCouriers(false));
    for (let index = 0; index < 3; index++) {
      play(`group.save.${index + 1}`, () => { this.groups[index] = [...this.selected]; this.sfx.select(); this.feel('select'); });
      play(`group.recall.${index + 1}`, () => {
        this.selected = new Set(this.groups[index].filter((id) => this.alive(id)));
        this.sfx.select(); this.feel('select');
      });
      play(`group.smart.${index + 1}`, () => {
        const live = this.groups[index].filter((id) => this.alive(id));
        if (live.length > 0) {
          this.selected = new Set(live);
        } else if (this.selected.size > 0) {
          this.groups[index] = [...this.selected];
        }
        this.sfx.select(); this.feel('select');
      });
    }
    onAction(SCENE_START, () => { if (this.context() === 'scene') this.training?.confirm(); });
    onAction(SCENE_TOGGLE_EXAMPLE, () => { if (this.context() === 'scene') this.training?.toggleExample(); });
    onAction(SCENE_EXIT, () => { if (this.context() === 'scene') this.training?.requestEnd(); });
    onAction(SCENE_POKE, (pulse) => { if (this.context() === 'scene') this.training?.poke(pulse); });
    onAction('camera.pan.forward', (pulse) => this.viewMove(pulse, 1, 0));
    onAction('camera.pan.back', (pulse) => this.viewMove(pulse, -1, 0));
    onAction('camera.pan.left', (pulse) => this.viewMove(pulse, 0, -1));
    onAction('camera.pan.right', (pulse) => this.viewMove(pulse, 0, 1));
    onAction('camera.orbit.left', (pulse) => this.viewOrbit(pulse, 1));
    onAction('camera.orbit.right', (pulse) => this.viewOrbit(pulse, -1));
    onAction('camera.zoom.in', (pulse) => this.viewZoom(pulse, -1));
    onAction('camera.zoom.out', (pulse) => this.viewZoom(pulse, 1));
    onAction('camera.pan.pointer', (pulse) => {
      if (this.context() === 'menu' || this.context() === 'scene') return;
      if (this.renderer.xr.isPresenting) this.slideTable(-(pulse.dx ?? 0) * 0.001, (pulse.dy ?? 0) * 0.001);
      else this.desktop.slide(pulse.dx ?? 0, pulse.dy ?? 0);
    });
    onAction('camera.orbit.pointer', (pulse) => {
      if (this.context() === 'menu' || this.context() === 'scene') return;
      if (this.renderer.xr.isPresenting) this.yawTable(-(pulse.dx ?? 0) * 0.005);
      else this.desktop.orbit(-(pulse.dx ?? 0) * 0.005, (pulse.dy ?? 0) * 0.005);
    });
    onAction('camera.home', () => { if (this.context() === 'battlefield' || this.context() === 'placement') this.focusHome(); });
    onAction('camera.reset', () => { if (this.context() === 'battlefield' || this.context() === 'placement') this.resetTable(); });
    onAction('camera.focus', (pulse) => {
      if (this.context() !== 'battlefield' && this.context() !== 'placement') return;
      if (this.targetPower === 'scan' && pulse.x !== undefined && pulse.z !== undefined) {
        this.castScanAt(pulse.x, pulse.z);
        return;
      }
      if (this.targetPower === 'patrol' && pulse.x !== undefined && pulse.z !== undefined) {
        this.issuePatrolAt(pulse.x, pulse.z);
        return;
      }
      this.focusMap(pulse.x ?? 0, pulse.z ?? 0);
    });
    onAction('alert.look', () => {
      if (this.context() === 'menu' || this.context() === 'scene') return;
      if (this.view.contacts().length > 0) this.coach.note('contact');
      this.lookAtContact();
    });
    onAction('relic.look', () => {
      if (this.context() === 'menu' || this.context() === 'scene') return;
      this.lookAtRelic();
    });
    play('power.scan', () => this.triggerScanPower());
    play('power.overcharge', () => this.triggerOverchargePower());
    play('drop.beacon', () => this.triggerDropBeacon());
    play('camera.trench', () => this.toggleTrench());
    play('order.arc', (pulse) => {
      if (this.arcDrawing || (pulse.pointer && (pulse.dx !== undefined || pulse.pointer.rect))) {
        this.finishArcDraw();
        return;
      }
      this.toggleArcDraw();
    });
    play('doctrine.lever', () => this.throwDoctrineLever());
    play('doctrine.power', () => this.triggerDoctrinePower());
    play('tether.bridge', () => this.toggleTetherBridge());
    play('level.focus', () => this.cycleDeckFocus());
    play('queue.cancel', () => this.cancelQueuedUnit());
    onAction('table.tilt.near', () => this.tipTable(-1));
    onAction('table.tilt.far', () => this.tipTable(1));
    onAction('table.tilt.step', () => this.stepLean());
    onAction('table.recenter', () => this.recenterTable());
    onAction('table.grab', (pulse) => { if (pulse.index !== undefined) this.grabIds.add(pulse.index); });
    onAction('table.scale', (pulse) => { if (pulse.index !== undefined) this.scaleIds.add(pulse.index); });
    onAction('menu.toggle', () => {
      if (this.buildMenuOpen) {
        this.buildMenuOpen = false;
        this.sfx.select(); this.feel('select');
        return;
      }
      this.menu.toggle();
    });
    onAction('menu.close', () => this.menu.handleEscape());
    onAction('menu.point', (pulse) => this.menuPoint(pulse));
    onAction('ui.poke', (pulse) => this.poke(pulse));
    onAction('match.restart', () => this.restart());
    onAction('match.nextMap', () => this.nextMap());
  }

  private previewBox(frame: ActionFrame): void {
    const box = frame.xrMarquee;
    if (!box || this.context() === 'menu' || this.context() === 'scene') {
      this.marquee.visible = false;
      this.view.showSweepBubble(0, 0, 0);
      return;
    }
    const start = this.pickRay(box.startOrigin, box.startDir);
    const end = this.pickRay(box.origin, box.dir);
    if (!start || !end) {
      this.marquee.visible = false;
      this.view.showSweepBubble(0, 0, 0);
      return;
    }
    const y = 0.2;
    const pos = this.marquee.geometry.getAttribute('position') as THREE.BufferAttribute;
    pos.setXYZ(0, start.x, y, start.z);
    pos.setXYZ(1, end.x, y, start.z);
    pos.setXYZ(2, end.x, y, end.z);
    pos.setXYZ(3, start.x, y, end.z);
    pos.needsUpdate = true;
    this.marquee.visible = true;
    // Also render a glowing 3D sweep bubble centered on the VR selection sweep for clear depth reading.
    const cx = (start.x + end.x) * 0.5;
    const cz = (start.z + end.z) * 0.5;
    const radius = Math.max(0.85, Math.hypot(end.x - start.x, end.z - start.z) * 0.54);
    this.view.showSweepBubble(cx, cz, radius);
  }

  private capture(snapshot: DeviceSnapshot): void {
    if (!this.menu.armed) {
      if (buttonsDown(snapshot)) return;
      this.menu.armed = true;
    }
    const edge = this.router.detectEdge(snapshot);
    if (!edge) return;
    if (edge.kind === 'key' && edge.code === 'Escape') {
      this.menu.cancelCapture();
      return;
    }
    if (edge.kind === 'gesture' && edge.gesture === 'poke') {
      const hand = snapshot.xr.find((item) => item.pokeDown);
      if (hand?.pokeSurface === 'menu') {
        const id = this.menu.hitUv(hand.pokeU, hand.pokeV);
        if (id) {
          this.menu.activate(id);
          return;
        }
      }
    }
    this.menu.offer(edge);
  }

  private selectAt(pulse: ActionPulse, additive: boolean): void {
    if (this.grabbed(pulse) || this.consumeUi(pulse)) return;
    this.buildMenuOpen = false;
    const hit = this.pick(pulse, false);
    if (hit && hit.kind === 'ground' && this.tryLeverAt(hit)) return;
    if (this.tetherArmed && hit) {
      this.pickTetherAnchorAt(hit.x, hit.z);
      return;
    }
    if (hit && (hit.kind === 'unit' || hit.kind === 'building')) {
      this.pickEntity(hit.id, additive, pulse.hand);
      return;
    }
    if (hit && (hit.kind === 'feature' || hit.kind === 'node')) {
      this.selected = new Set([hit.id]);
      this.sfx.select(); this.feel('select', pulse.hand);
      return;
    }
    if (!additive) this.selected.clear();
  }

  private boxAt(pulse: ActionPulse, additive: boolean): void {
    if (this.grabbed(pulse)) return;
    this.buildMenuOpen = false;
    const rect = pulse.pointer?.rect;
    if (rect && !pulse.pointer?.rayOrigin) {
      this.selectScreen(rect, additive);
      this.sfx.select(); this.feel('select');
      return;
    }
    const start = this.pickRay(pulse.pointer?.startRayOrigin, pulse.pointer?.startRayDir);
    const end = this.pickRay(pulse.pointer?.rayOrigin, pulse.pointer?.rayDir);
    if (!start || !end) return;
    this.selectMap(start.x, start.z, end.x, end.z, additive);
    this.sfx.select(); this.feel('select');
  }

  private pointerUse(pulse: ActionPulse): void {
    if (this.grabbed(pulse) || this.consumeUi(pulse)) return;
    const selectHit = this.pick(pulse, false);
    if (selectHit && this.tryLeverAt(selectHit)) return;
    if (this.tetherArmed && selectHit) {
      this.pickTetherAnchorAt(selectHit.x, selectHit.z);
      return;
    }
    if (this.hover && this.tryLeverAt(this.hover) && this.playerUnits().length === 0) return;
    if (selectHit && (selectHit.kind === 'unit' || selectHit.kind === 'building') && this.owns(selectHit)) {
      this.pickEntity(selectHit.id, this.modifier, pulse.hand);
      return;
    }
    if (selectHit && (selectHit.kind === 'feature' || selectHit.kind === 'node') && this.playerUnits().length === 0) {
      this.selected = new Set([selectHit.id]);
      this.sfx.select(); this.feel('select', pulse.hand);
      return;
    }
    if (this.playerUnits().length) {
      const cmdHit = this.pick(pulse, true);
      this.issue(cmdHit, pulse.hand);
    } else if (!this.modifier) {
      this.buildMenuOpen = false;
      this.selected.clear();
    }
  }

  private confirmBuild(pulse: ActionPulse): void {
    if (this.consumeUi(pulse)) return;
    const hit = this.pick(pulse, false);
    if (!hit) return;
    if (this.targetPower === 'scan') {
      this.castScanAt(hit.x, hit.z);
      return;
    }
    if (this.targetPower === 'overcharge') {
      this.castOverchargeAt(hit.x, hit.z);
      return;
    }
    if (this.targetPower === 'patrol') {
      this.issuePatrolAt(hit.x, hit.z);
      return;
    }
    if (this.targetPower === 'drop') {
      this.castDropAt(hit.x, hit.z);
      return;
    }
    if (this.targetPower === 'doctrine') {
      this.castDoctrineAt(hit.x, hit.z);
      return;
    }
    const pad = this.pickGround(pulse) ?? hit;
    this.tryPlace(pad.x, pad.z);
  }

  private cancelBuild(): void {
    this.build = null;
    this.targetPower = null;
    this.arcArmed = false;
    this.arcDrawing = false;
    this.arcStroke = [];
    this.view.showBeaconToss({ x: 0, z: 0 }, null);
    this.buildMenuOpen = false;
    this.view.showGhost(null, 0, 0, false);
    this.view.showRangeRing(0, 0, 0);
  }

  private toggleBuildMenu(): void {
    if (this.build) {
      this.build = null;
      this.view.showGhost(null, 0, 0, false);
      this.buildMenuOpen = true;
      this.sfx.select(); this.feel('select');
      return;
    }
    this.buildMenuOpen = !this.buildMenuOpen;
    this.sfx.select(); this.feel('select');
  }

  private toggleBuild(kind: BuildingKind): void {
    this.buildMenuOpen = false;
    this.targetPower = null;
    this.build = this.build === kind ? null : kind;
    this.sfx.select(); this.feel('select');
  }

  private triggerSlot(index: number): void {
    const slot = this.currentContextMenu().slots[index];
    if (!slot) return;
    if (!slot.enabled) {
      this.note(slot.why || `${slot.label}: ${slot.sub}`);
      return;
    }
    emitAction(slot.id);
  }

  private orderGatherNearest(): void {
    const couriers = this.playerUnits().filter((id) => this.sim.unitById(id)?.kind === 'courier');
    if (!couriers.length) return;
    const anchor = this.sim.unitById(couriers[0])!;
    const node = this.sim.nearestNode(anchor.x, anchor.z);
    if (!node) {
      this.note('No active resource veins');
      return;
    }
    this.sim.command(0, couriers, { type: 'gather', nodeId: node.id, x: node.cx + 1, z: node.cz + 1 });
    this.sfx.command(); this.feel('command');
    this.view.addPing(node.cx + 1, node.cz + 1);
  }

  private orderReturnCargo(): void {
    const hauling = this.playerUnits().filter((id) => {
      const u = this.sim.unitById(id);
      return u?.kind === 'courier' && !!u.carry;
    });
    if (!hauling.length) {
      this.note('No Rigger is carrying cargo');
      return;
    }
    this.sim.command(0, hauling, { type: 'return' });
    this.sfx.command(); this.feel('command');
  }

  private orderEngage(): void {
    const squad = this.playerUnits().filter((id) => this.sim.unitById(id)?.kind !== 'courier');
    if (!squad.length) return;
    const lead = this.sim.unitById(squad[0])!;
    let targetX = MAP_W / 2;
    let targetZ = MAP_H / 2;
    let bestD = Infinity;
    for (const unit of this.sim.units) {
      if (!unit.alive || unit.owner === 0 || !this.sim.cellVisible(0, unit.x, unit.z)) continue;
      const d = Math.hypot(unit.x - lead.x, unit.z - lead.z);
      if (d < bestD) {
        bestD = d;
        targetX = unit.x;
        targetZ = unit.z;
      }
    }
    if (!Number.isFinite(bestD)) {
      for (const b of this.sim.buildings) {
        if (!b.alive || b.owner === 0) continue;
        const stat = BUILDING_STATS[b.kind];
        const bx = b.cx + stat.w / 2;
        const bz = b.cz + stat.h / 2;
        if (!this.sim.footprintExplored(0, b.cx, b.cz, stat.w, stat.h)) continue;
        const d = Math.hypot(bx - lead.x, bz - lead.z);
        if (d < bestD) {
          bestD = d;
          targetX = bx;
          targetZ = bz;
        }
      }
    }
    this.sim.command(0, squad, { type: 'move', x: targetX, z: targetZ, attackMove: true });
    this.sfx.command(); this.feel('command');
    this.view.addPing(targetX, targetZ);
  }

  private orderFocus(): void {
    const selectedCombat = this.playerUnits().filter((id) => this.sim.unitById(id)?.kind !== 'courier');
    const squad = selectedCombat.length
      ? selectedCombat
      : this.sim.units.filter((u) => u.alive && u.owner === 0 && u.kind !== 'courier').map((u) => u.id);
    if (!squad.length) {
      this.note('Select or train combat units to focus-fire');
      return;
    }
    let targetId: number | null = null;
    if (this.hover && (this.hover.kind === 'unit' || this.hover.kind === 'building') && this.hover.owner !== 0) {
      targetId = this.hover.id;
    }
    if (targetId === null) {
      let cx = 0;
      let cz = 0;
      for (const id of squad) {
        const u = this.sim.unitById(id);
        if (u) {
          cx += u.x;
          cz += u.z;
        }
      }
      cx /= squad.length;
      cz /= squad.length;
      let bestD = Infinity;
      for (const unit of this.sim.units) {
        if (!unit.alive || unit.owner === 0 || !this.sim.cellVisible(0, unit.x, unit.z)) continue;
        const d = Math.hypot(unit.x - cx, unit.z - cz);
        if (d < bestD) {
          bestD = d;
          targetId = unit.id;
        }
      }
      if (targetId === null) {
        for (const b of this.sim.buildings) {
          if (!b.alive || b.owner === 0) continue;
          const st = BUILDING_STATS[b.kind];
          if (!this.sim.footprintExplored(0, b.cx, b.cz, st.w, st.h)) continue;
          const d = Math.hypot(b.cx + st.w / 2 - cx, b.cz + st.h / 2 - cz);
          if (d < bestD) {
            bestD = d;
            targetId = b.id;
          }
        }
      }
    }
    if (targetId === null) {
      this.note('No visible enemy to focus');
      return;
    }
    this.sim.setFocusTarget(0, targetId);
    this.sim.command(0, squad, { type: 'attack', targetId });
    this.sfx.command(); this.feel('command');
  }

  private orderRetreat(): void {
    const squad = this.playerUnits().filter((id) => this.sim.unitById(id)?.kind !== 'courier');
    if (!squad.length) return;
    const foundry = this.sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'foundry');
    if (!foundry) return;
    const tx = foundry.cx + 1.5;
    const tz = foundry.cz + BUILDING_STATS.foundry.h + 1.2;
    this.sim.command(0, squad, { type: 'move', x: tx, z: tz, attackMove: false });
    this.sfx.command(); this.feel('command');
    this.view.addPing(tx, tz);
  }

  private orderAssistSelected(): void {
    const site = [...this.selected]
      .map((id) => this.sim.buildingById(id))
      .find((b) => b?.alive && b.owner === 0 && b.buildLeft > 0);
    if (!site) return;
    const stat = BUILDING_STATS[site.kind];
    const cx = site.cx + stat.w / 2;
    const cz = site.cz + stat.h / 2;
    const couriers = this.sim.units.filter((u) => u.alive && u.owner === 0 && u.kind === 'courier');
    couriers.sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz));
    const idleFirst = couriers.find((u) => !u.order && !u.carry) ?? couriers[0];
    if (!idleFirst) {
      this.note('No Rigger available');
      return;
    }
    this.sim.command(0, [idleFirst.id], { type: 'assist', buildingId: site.id, x: cx, z: cz });
    this.sfx.command(); this.feel('command');
    this.view.addPing(cx, cz);
  }

  private orderCallIdle(): void {
    const hall = [...this.selected]
      .map((id) => this.sim.buildingById(id))
      .find((b) => b?.alive && b.owner === 0);
    const idle = this.sim.units.filter((u) => u.alive && u.owner === 0 && u.kind === 'courier' && !u.order && !u.hold && !u.carry);
    if (!idle.length) {
      this.note('No idle Riggers');
      return;
    }
    const ax = hall ? hall.cx + 1 : idle[0].x;
    const az = hall ? hall.cz + 1 : idle[0].z;
    const node = this.sim.nearestNode(ax, az);
    if (!node) return;
    this.sim.command(0, idle.map((u) => u.id), { type: 'gather', nodeId: node.id, x: node.cx + 1, z: node.cz + 1 });
    this.sfx.command(); this.feel('command');
    this.view.addPing(node.cx + 1, node.cz + 1);
  }

  private selectByHall(kind: BuildingKind): void {
    this.buildMenuOpen = false;
    const hall = this.sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === kind);
    if (!hall) {
      if (BUILDING_STATS[kind].placeable) {
        this.toggleBuild(kind);
        this.note(`Place ${BUILDING_STATS[kind].label} on the mesa`);
      } else {
        this.note(`No ${BUILDING_STATS[kind].label} built`);
      }
      return;
    }
    this.selected = new Set([hall.id]);
    this.sfx.select(); this.feel('select');
  }

  private selectCouriers(preferIdle: boolean): void {
    this.buildMenuOpen = false;
    const inSel = this.playerUnits().filter((id) => this.sim.unitById(id)?.kind === 'courier');
    const idle = this.sim.units
      .filter((u) => u.alive && u.owner === 0 && u.kind === 'courier' && !u.order && !u.hold && !u.carry)
      .map((u) => u.id);
    const all = this.sim.units.filter((u) => u.alive && u.owner === 0 && u.kind === 'courier').map((u) => u.id);
    const pick = preferIdle ? (idle.length ? idle : all) : (inSel.length ? inSel : all);
    if (!pick.length) {
      this.note('No Riggers ready');
      return;
    }
    this.selected = new Set(pick);
    this.sfx.select(); this.feel('select');
    this.coach.note('select');
  }

  private selectCombat(): void {
    this.buildMenuOpen = false;
    const inSel = this.playerUnits().filter((id) => this.sim.unitById(id)?.kind !== 'courier');
    const all = this.sim.units.filter((u) => u.alive && u.owner === 0 && u.kind !== 'courier').map((u) => u.id);
    const pick = inSel.length && inSel.length < this.playerUnits().length ? inSel : all;
    if (!pick.length) {
      this.note('No combat units trained');
      return;
    }
    this.selected = new Set(pick);
    this.sfx.select(); this.feel('select');
  }

  private train(kind: UnitKind): void {
    const stat = UNIT_STATS[kind];
    const preferred = [...this.selected].find((id) => this.sim.buildingById(id)?.kind === stat.builtAt);
    const result = this.sim.train(0, kind, preferred);
    if (!result.ok) {
      this.note(result.reason ?? 'Cannot train');
      return;
    }
    const hall = (preferred !== undefined ? this.sim.buildingById(preferred) : undefined)
      ?? this.sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === stat.builtAt && b.buildLeft <= 0);
    if (hall) {
      const bStat = BUILDING_STATS[hall.kind];
      this.view.addCallout(hall.cx + bStat.w / 2, hall.cz + bStat.h / 2, `+${stat.label.toUpperCase()}`, '#7ef0e4');
    }
    this.note(`Training ${stat.label} (${stat.train}s)`);
    this.sfx.command();
    this.feel('command');
  }

  private chooseKiln(fire: KilnFire): void {
    const result = this.sim.chooseKiln(0, fire);
    if (!result.ok) {
      this.note(result.reason ?? 'The kiln stays');
      return;
    }
    this.note(fire === 'lance' ? 'Breach Doctrine locked. Rifle Troopers and Railgun Marksmen for the match.' : 'Bulwark Doctrine locked. Bulwarks and Siege Mechs for the match.');
    this.sfx.command();
    this.feel('command');
  }

  private menuPoint(pulse: ActionPulse): void {
    if (!pulse.pointer?.rayOrigin || !pulse.pointer.rayDir) return;
    const ray = rayFrom(pulse.pointer.rayOrigin, pulse.pointer.rayDir);
    const id = this.menu.raycast(ray);
    if (id) {
      this.menu.activate(id);
      return;
    }
    const uv = this.xr.raycastWrist(ray);
    if (!uv) return;
    const action = this.hud.hitVr(uv.u, uv.v);
    if (action) this.runHud(action);
  }

  private poke(pulse: ActionPulse): void {
    const pointer = pulse.pointer;
    if (!pointer || pointer.u === undefined || pointer.v === undefined) return;
    if (pointer.surface === 'menu') {
      const id = this.menu.hitUv(pointer.u, pointer.v);
      if (id) this.menu.activate(id);
      return;
    }
    if (pointer.surface === 'minimap') {
      this.handleRimMinimap(pointer.u, pointer.v, pulse.hand);
      return;
    }
    if (pointer.surface === 'wrist') {
      const trainId = this.hud.hitTrain(pointer.u, pointer.v);
      if (trainId) {
        this.startTraining(trainId);
        return;
      }
      const action = this.hud.hitVr(pointer.u, pointer.v);
      if (action) this.runHud(action);
    }
  }

  private consumeUi(pulse: ActionPulse): boolean {
    const pointer = pulse.pointer;
    if (!pointer?.rayOrigin || !pointer.rayDir) return false;
    if (this.hitUiRay(pointer.rayOrigin, pointer.rayDir)) return true;
    if (pointer.startRayOrigin && pointer.startRayDir) {
      return this.hitUiRay(pointer.startRayOrigin, pointer.startRayDir);
    }
    return false;
  }

  private hitUiRay(origin: [number, number, number], dir: [number, number, number]): boolean {
    const ray = rayFrom(origin, dir);
    if (this.menu.open) {
      const id = this.menu.raycast(ray);
      if (id) {
        this.menu.activate(id);
        return true;
      }
    }
    const uv = this.xr.raycastWrist(ray);
    if (uv) {
      const trainId = this.hud.hitTrain(uv.u, uv.v);
      if (trainId) {
        this.startTraining(trainId);
        return true;
      }
      const action = this.hud.hitVr(uv.u, uv.v);
      if (!action) return false;
      this.runHud(action);
      return true;
    }
    const mapUv = this.xr.raycastMinimap(ray);
    if (mapUv) {
      this.handleRimMinimap(mapUv.u, mapUv.v);
      return true;
    }
    return false;
  }

  private handleRimMinimap(u: number, v: number, hand?: 'left' | 'right' | 'either' | 'none'): void {
    const x = Math.max(1, Math.min(MAP_W - 1, u * MAP_W));
    const z = Math.max(1, Math.min(MAP_H - 1, (1 - v) * MAP_H));
    if (this.targetPower === 'scan') {
      this.castScanAt(x, z);
      return;
    }
    if (this.targetPower === 'patrol') {
      this.issuePatrolAt(x, z);
      return;
    }
    if (this.targetPower === 'drop') {
      this.castDropAt(x, z);
      return;
    }
    if (this.targetPower === 'doctrine') {
      this.castDoctrineAt(x, z);
      return;
    }
    this.bringToGaze(x, z);
    this.view.addPing(x, z);
    this.sfx.select();
    this.feel('select', hand);
  }

  private runHud(action: HudAction): void {
    if (action === 'coach.skip') {
      this.dismissCoach();
      return;
    }
    emitAction(action);
  }

  /** Pinch zoom, two-finger orbit and drag-pan from a phone. Only on the open battlefield. */
  private applyTouchCamera(presenting: boolean): void {
    const touch = this.desktop.takeTouchCamera();
    if (presenting || this.context() === 'menu' || this.context() === 'scene') return;
    if (touch.zoom !== 1) this.desktop.zoom(touch.zoom);
    if (touch.yaw !== 0) this.desktop.orbit(touch.yaw, 0);
    if (!this.arcArmed && (touch.panX !== 0 || touch.panY !== 0)) this.desktop.panByPixels(touch.panX, touch.panY);
  }

  private viewMove(pulse: ActionPulse, forward: number, strafe: number): void {
    if (this.context() === 'menu') return;
    const scale = pulse.value ?? 1;
    if (this.renderer.xr.isPresenting) {
      this.slideTable(strafe * 0.45 * this.dt * scale, -forward * 0.45 * this.dt * scale);
      return;
    }
    this.desktop.pan(forward * scale, strafe * scale, this.dt);
  }

  private viewOrbit(pulse: ActionPulse, direction: number): void {
    if (this.context() === 'menu') return;
    const amount = direction * (pulse.value ?? 1) * this.dt * 0.8;
    if (this.renderer.xr.isPresenting) this.yawTable(amount);
    else this.desktop.orbit(amount, 0);
  }

  private viewZoom(pulse: ActionPulse, sign: number): void {
    if (this.context() === 'menu') return;
    const raw = pulse.value ?? 1;
    const magnitude = raw > 2 ? raw * 0.001 : raw * this.dt * 0.85;
    if (this.renderer.xr.isPresenting) {
      const max = this.trenchOn ? 0.22 : 0.09;
      const next = THREE.MathUtils.clamp(this.view.table.scale.x * Math.exp(sign * magnitude), 0.012, max);
      this.view.table.scale.setScalar(next);
      return;
    }
    this.desktop.zoom(Math.exp(sign * magnitude));
  }

  private tipTable(sign: number): void {
    if (this.context() === 'menu' || this.context() === 'scene') return;
    this.view.nudgeLean(sign, this.dt);
  }

  private stepLean(): void {
    if (this.context() === 'menu' || this.context() === 'scene') return;
    const stops = this.draftingTilt ? LEAN_DRAFTING : LEAN_FLAT;
    let index = 0;
    let best = Infinity;
    stops.forEach((stop, i) => {
      const distance = Math.abs(stop - this.view.leanAngle);
      if (distance < best) {
        best = distance;
        index = i;
      }
    });
    this.view.setLean(stops[(index + 1) % stops.length] ?? 0);
    this.feel('detent');
  }

  /** Ergonomically snap the VR tabletop to chest height directly in front of the user's current gaze. */
  private recenterTable(): void {
    if (!this.renderer.xr.isPresenting) {
      this.resetTable();
      return;
    }
    const head = this.renderer.xr.getCamera();
    head.getWorldPosition(_ear);
    head.getWorldDirection(_earForward);
    _earForward.y = 0;
    if (_earForward.lengthSq() < 1e-4) _earForward.set(0, 0, -1);
    else _earForward.normalize();
    const tableY = Math.max(0.62, Math.min(1.18, _ear.y - 0.56));
    this.view.table.position.set(_ear.x + _earForward.x * 0.56, tableY, _ear.z + _earForward.z * 0.56);
    const yaw = Math.atan2(-_earForward.x, -_earForward.z);
    this.view.table.quaternion.setFromAxisAngle(_up, yaw);
    this.view.table.scale.setScalar(0.04);
    this.view.setLean(this.restingLean());
    this.note('Table recentered to your gaze');
    this.sfx.select();
    this.feel('detent');
  }

  private slideTable(x: number, z: number): void {
    this.view.table.position.x += x;
    this.view.table.position.z += z;
  }

  private yawTable(yaw: number): void {
    if (Math.abs(yaw) < 1e-6) return;
    _yaw.setFromAxisAngle(_up, yaw);
    this.view.table.quaternion.premultiply(_yaw);
  }

  private nextMap(): void {
    this.activeDailyDate = null;
    const idx = MAP_PRESETS.findIndex((m) => m.id === this.mapId);
    const next = MAP_PRESETS[(idx + 1) % MAP_PRESETS.length] ?? MAP_PRESETS[0];
    this.mapName = next.name;
    this.restart(next.seed, next.id);
    this.note(`Next mesa: ${next.name}`);
  }

  private restart(seed = this.seed, mapId = this.mapId): void {
    this.seed = seed;
    this.mapId = mapId;
    this.sim = new Simulation(seed, mapId, this.boardTwist);
    this.sim.rival = this.rival;
    this.view.setRivalSkin(this.rival === 'aegis' ? 'aegis' : 'varn');
    if (this.revealMap) this.sim.revealAll(0);
    this.ai = new Opponent(this.aiTemperament, this.aiDifficulty);
    this.view.bind(this.sim);
    this.sfx.setBiome(mapId);
    this.sfx.setTension(0);
    this.onMapChange?.(mapId);
    const theme = BIOME_THEMES[mapId];
    const twistNote = this.boardTwist === 'classic' ? '' : ` · ${BOARD_TWIST_LABEL[this.boardTwist]}`;
    this.note(`${this.mapName}${twistNote} — ${theme.modifierLabel}: ${theme.modifierBlurb}`);
    this.hud.setContact(false, this.lookHint);
    this.selected.clear();
    this.build = null;
    this.targetPower = null;
    this.arcArmed = false;
    this.arcDrawing = false;
    this.arcStroke = [];
    this.trenchOn = false;
    this.trenchBlend = 0;
    this.trenchSaved = null;
    this.desktop.trench = false;
    this.tetherArmed = false;
    this.tetherFrom = null;
    this.tetherGrip = null;
    this.deckFocus = 'all';
    this.desktop.underView = false;
    this.hud.setDeckFocusLabel(DECK_LABEL.all);
    this.hud.setDoctrinePowerLabel(doctrinePowerShort(null));
    this.view.phase3.setDeckFocus('all', this.sim);
    this.view.phase3.showTetherPreview(null, null);
    this.buildMenuOpen = false;
    this.userPaused = false;
    this.hud.setMatchPaused(false);
    this.groups = [[], [], []];
    this.menu.close();
    this.sfx.select(); this.feel('select');
  }

  private desktopHover(commandMode = false): PickHit | null {
    this.desktop.ray(_worldRay);
    rayToMap(_worldRay, this.view.mapRoot, _mapRay);
    return pickMap(this.sim, _mapRay, commandMode ? { commandOwner: 0 } : {});
  }

  private xrHover(snapshot: DeviceSnapshot, commandMode = false): PickHit | null {
    const wrist = activeProfile().wrist;
    let best: PickHit | null = null;
    let bestPrimary = false;
    for (const pointer of snapshot.xr) {
      const hit = this.pickRay(pointer.rayOrigin, pointer.rayDir, commandMode);
      if (!hit) continue;
      const primary = pointer.hand !== wrist;
      if (!best || (primary && !bestPrimary) || (primary === bestPrimary && hit.t < best.t)) {
        best = hit;
        bestPrimary = primary;
      }
    }
    return best;
  }

  private pick(pulse: ActionPulse, commandMode = false): PickHit | null {
    if (pulse.pointer?.rayOrigin && pulse.pointer.rayDir) {
      return this.pickRay(pulse.pointer.rayOrigin, pulse.pointer.rayDir, commandMode);
    }
    return this.desktopHover(commandMode);
  }

  private pickRay(origin: [number, number, number] | undefined, dir: [number, number, number] | undefined, commandMode = false): PickHit | null {
    if (!origin || !dir) return null;
    _rayOrigin.set(origin[0], origin[1], origin[2]);
    _rayDir.set(dir[0], dir[1], dir[2]);
    _worldRay.set(_rayOrigin, _rayDir);
    rayToMap(_worldRay, this.view.mapRoot, _mapRay);
    return pickMap(this.sim, _mapRay, commandMode ? { commandOwner: 0 } : {});
  }

  private pickGround(pulse: ActionPulse): PickHit | null {
    if (pulse.pointer?.rayOrigin && pulse.pointer.rayDir) {
      _rayOrigin.set(pulse.pointer.rayOrigin[0], pulse.pointer.rayOrigin[1], pulse.pointer.rayOrigin[2]);
      _rayDir.set(pulse.pointer.rayDir[0], pulse.pointer.rayDir[1], pulse.pointer.rayDir[2]);
      _worldRay.set(_rayOrigin, _rayDir);
      rayToMap(_worldRay, this.view.mapRoot, _mapRay);
      return pickMap(this.sim, _mapRay, { groundOnly: true });
    }
    this.desktop.ray(_worldRay);
    rayToMap(_worldRay, this.view.mapRoot, _mapRay);
    return pickMap(this.sim, _mapRay, { groundOnly: true });
  }

  private updateGhost(): void {
    if (this.targetPower && this.hover && this.context() !== 'menu') {
      this.view.showGhost(null, 0, 0, false);
      this.view.showRangeRing(
        this.hover.x,
        this.hover.z,
        this.targetPower === 'scan'
          ? 7.5
          : this.targetPower === 'drop'
            ? 1.8
            : this.targetPower === 'doctrine'
              ? doctrinePowerRadius(this.sim.kilnOf(0))
              : 6.5,
        this.targetPower === 'scan'
          ? '#ffe066'
          : this.targetPower === 'drop'
            ? '#ffb14a'
            : this.targetPower === 'doctrine'
              ? this.sim.kilnOf(0) === 'plate'
                ? '#7ef0e4'
                : '#ff6b4a'
              : '#7ef0e4',
      );
      return;
    }
    if (!this.build || !this.hover || this.context() === 'menu') {
      this.view.showGhost(null, 0, 0, false);
      return;
    }
    const stat = BUILDING_STATS[this.build];
    const cx = Math.floor(this.hover.x) - Math.floor((stat?.w ?? 2) / 2);
    const cz = Math.floor(this.hover.z) - Math.floor((stat?.h ?? 2) / 2);
    const ok = this.sim.placementError(0, this.build, cx, cz) === null;
    this.view.showGhost(this.build, cx, cz, ok);
  }

  private tryPlace(x: number, z: number): void {
    if (!this.build) return;
    const stat = BUILDING_STATS[this.build];
    const cx = Math.floor(x) - Math.floor(stat.w / 2);
    const cz = Math.floor(z) - Math.floor(stat.h / 2);
    let helpers = this.playerUnits().filter((id) => this.sim.unitById(id)?.kind === 'courier');
    if (!helpers.length) {
      const candidates = this.sim.units.filter((u) => u.alive && u.owner === 0 && u.kind === 'courier');
      candidates.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
      const picked = candidates.find((u) => !u.order && !u.carry) ?? candidates[0];
      if (picked) helpers = [picked.id];
    }
    const result = this.sim.place(0, this.build, cx, cz, helpers);
    if (!result.ok) this.note(result.reason ?? 'Cannot build there');
    else {
      if (result.id && this.harness.instantBuild) {
        const built = this.sim.buildingById(result.id);
        if (built) built.buildLeft = 0;
      }
      if (result.id !== undefined) {
        this.selected = new Set([result.id]);
      }
      if (this.build === 'armory') this.coach.note('armory');
      this.view.addCallout(cx + stat.w / 2, cz + stat.h / 2, `BUILDING ${stat.label.toUpperCase()}`, '#f0c27a');
      this.note(
        this.harness.instantBuild
          ? `${stat.label} ready`
          : `${stat.label} placed — Rigger building (${stat.build}s)`,
      );
      this.sfx.place(); this.feel('place');
      this.build = null;
      this.buildMenuOpen = false;
    }
  }

  private issue(hit: PickHit | null, hand?: 'left' | 'right' | 'either' | 'none'): void {
    const units = this.playerUnits();
    if (!hit) return;
    if (!units.length) {
      if (hit.kind === 'ground' || hit.kind === 'node') {
        for (const id of this.selected) {
          const building = this.sim.buildingById(id);
          if (building?.alive && building.owner === 0) {
            this.sim.setRally(id, hit.x, hit.z, hit.kind === 'node' ? hit.id : undefined);
          }
        }
        this.sfx.command(); this.feel('command');
        this.view.addPing(hit.x, hit.z);
      }
      return;
    }
    if ((hit.kind === 'unit' || hit.kind === 'building') && !this.owns(hit)) {
      this.sim.command(0, units, { type: 'attack', targetId: hit.id });
    } else if (hit.kind === 'node') {
      this.sim.command(0, units, { type: 'gather', nodeId: hit.id, x: hit.x, z: hit.z });
    } else if (hit.kind === 'feature') {
      const couriers = units.filter((id) => this.sim.unitById(id)?.kind === 'courier');
      const combat = units.filter((id) => this.sim.unitById(id)?.kind !== 'courier');
      if (couriers.length) this.sim.command(0, couriers, { type: 'feature', featureId: hit.id, mode: 'harvest' });
      if (combat.length) {
        if (couriers.length) {
          this.sim.command(0, combat, { type: 'move', x: hit.x, z: hit.z, attackMove: true });
        } else {
          this.sim.command(0, combat, { type: 'feature', featureId: hit.id, mode: 'attack' });
        }
      }
    } else if (hit.kind === 'obelisk') {
      this.sim.command(0, units, { type: 'move', x: hit.x, z: hit.z, attackMove: true });
    } else if (hit.kind === 'building' && this.owns(hit)) {
      const building = this.sim.buildingById(hit.id);
      const couriers = units.filter((id) => this.sim.unitById(id)?.kind === 'courier');
      const combat = units.filter((id) => this.sim.unitById(id)?.kind !== 'courier');
      if (building && building.buildLeft > 0) {
        this.sim.command(0, units, { type: 'assist', buildingId: building.id, x: hit.x, z: hit.z });
      } else if (building && BUILDING_STATS[building.kind].dropoff && couriers.some((id) => !!this.sim.unitById(id)?.carry)) {
        if (couriers.length) this.sim.command(0, couriers, { type: 'return', buildingId: building.id });
        if (combat.length) this.sim.command(0, combat, { type: 'move', x: hit.x, z: hit.z, attackMove: true });
      } else if (building && building.hp < BUILDING_STATS[building.kind].hp && couriers.length) {
        this.sim.command(0, couriers, { type: 'repair', targetId: building.id, x: hit.x, z: hit.z });
        if (combat.length) this.sim.command(0, combat, { type: 'move', x: hit.x, z: hit.z, attackMove: true });
      } else {
        this.sim.command(0, units, { type: 'move', x: hit.x, z: hit.z, attackMove: true });
      }
    } else if (hit.kind === 'unit' && this.owns(hit)) {
      const targetUnit = this.sim.unitById(hit.id);
      const couriers = units.filter((id) => id !== hit.id && this.sim.unitById(id)?.kind === 'courier');
      const others = units.filter((id) => !couriers.includes(id));
      if (targetUnit && targetUnit.hp < targetUnit.hpMax && couriers.length) {
        this.sim.command(0, couriers, { type: 'repair', targetId: targetUnit.id, x: hit.x, z: hit.z });
        if (others.length) this.sim.command(0, others, { type: 'move', x: hit.x, z: hit.z, attackMove: true });
      } else {
        this.sim.command(0, units, { type: 'move', x: hit.x, z: hit.z, attackMove: true });
      }
    } else {
      this.sim.command(0, units, { type: 'move', x: hit.x, z: hit.z, attackMove: true });
    }
    this.sfx.command(); this.feel('command', hand);
    this.view.addPing(hit.x, hit.z);
    this.coach.note('command');
  }

  private pickEntity(id: number, additive: boolean, hand?: 'left' | 'right' | 'either' | 'none'): void {
    const now = performance.now();
    if (!additive && id === this.lastPickId && now - this.lastPickAt <= 340) {
      const clicked = this.sim.unitById(id);
      if (clicked && clicked.alive && clicked.owner === 0) {
        const sameKind = this.sim.units.filter((u) => u.alive && u.owner === 0 && u.kind === clicked.kind);
        const nearby = sameKind.filter((u) => Math.hypot(u.x - clicked.x, u.z - clicked.z) <= 18);
        const pool = nearby.length > 1 ? nearby : sameKind;
        this.selected = new Set(pool.map((u) => u.id));
        this.lastPickId = -1;
        this.note(`Selected ${pool.length} ${UNIT_STATS[clicked.kind].label}${pool.length === 1 ? '' : 's'}`);
        this.sfx.select();
        this.feel('select', hand);
        if (clicked.kind === 'courier') this.coach.note('select');
        return;
      }
    }
    this.lastPickId = id;
    this.lastPickAt = now;
    if (additive && this.selected.has(id)) this.selected.delete(id);
    else if (additive) this.selected.add(id);
    else this.selected = new Set([id]);
    this.sfx.select(); this.feel('select', hand);
    const unit = this.sim.unitById(id);
    if (unit?.alive && unit.owner === 0 && unit.kind === 'courier') this.coach.note('select');
  }

  private selectScreen(rect: { x: number; y: number; w: number; h: number }, additive: boolean): void {
    const ids: number[] = [];
    const width = window.innerWidth;
    const height = window.innerHeight;
    const inside = (x: number, y: number, z: number) => {
      this.view.worldPoint(x, y, z, _proj);
      _proj.project(this.camera);
      const sx = (_proj.x * 0.5 + 0.5) * width;
      const sy = (-_proj.y * 0.5 + 0.5) * height;
      return sx >= rect.x && sx <= rect.x + rect.w && sy >= rect.y && sy <= rect.y + rect.h;
    };
    for (const unit of this.sim.units) {
      if (!unit.alive || unit.owner !== 0) continue;
      if (inside(unit.x, this.sim.sampleHeight(unit.x, unit.z), unit.z)) ids.push(unit.id);
    }
    for (const building of this.sim.buildings) {
      if (!building.alive || building.owner !== 0) continue;
      const stat = BUILDING_STATS[building.kind];
      if (inside(building.cx + stat.w / 2, 1, building.cz + stat.h / 2)) ids.push(building.id);
    }
    if (!additive) this.selected.clear();
    for (const id of ids) this.selected.add(id);
  }

  private selectMap(x0: number, z0: number, x1: number, z1: number, additive: boolean): void {
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minZ = Math.min(z0, z1);
    const maxZ = Math.max(z0, z1);
    if (!additive) this.selected.clear();
    for (const unit of this.sim.units) {
      if (!unit.alive || unit.owner !== 0) continue;
      if (unit.x >= minX && unit.x <= maxX && unit.z >= minZ && unit.z <= maxZ) this.selected.add(unit.id);
    }
    for (const building of this.sim.buildings) {
      if (!building.alive || building.owner !== 0) continue;
      const stat = BUILDING_STATS[building.kind];
      const cx = building.cx + stat.w / 2;
      const cz = building.cz + stat.h / 2;
      if (cx >= minX && cx <= maxX && cz >= minZ && cz <= maxZ) this.selected.add(building.id);
    }
  }

  private updateHoverReadout(suppressed: boolean): void {
    if (suppressed || this.build || this.targetPower) {
      this.view.setHoverCard(null);
      if (suppressed) this.view.showRangeRing(0, 0, 0);
      return;
    }
    const h = this.hover;
    if (!h) {
      this.view.setHoverCard(null);
      this.view.showRangeRing(0, 0, 0);
      return;
    }
    if (h.kind === 'unit') {
      const u = this.sim.unitById(h.id);
      if (u?.alive) {
        const card = unitRoleCard(u.kind, this.sim.kilnOf(u.owner));
        this.view.setHoverCard(card, u.x, u.z, u.hp / Math.max(1, u.hpMax));
        const range = UNIT_STATS[u.kind].range;
        if (range > 2) this.view.showRangeRing(u.x, u.z, range, card.accent);
        else this.view.showRangeRing(0, 0, 0);
        return;
      }
    } else if (h.kind === 'building') {
      const b = this.sim.buildingById(h.id);
      if (b?.alive) {
        const stat = BUILDING_STATS[b.kind];
        const cx = b.cx + stat.w / 2;
        const cz = b.cz + stat.h / 2;
        const card = buildingRoleCard(b.kind);
        this.view.setHoverCard(card, cx, cz, b.hp / Math.max(1, stat.hp));
        if (stat.attackRange) this.view.showRangeRing(cx, cz, stat.attackRange, card.accent);
        else if (b.kind === 'waystation') this.view.showRangeRing(cx, cz, 4.8, '#7dff9b');
        else this.view.showRangeRing(0, 0, 0);
        return;
      }
    } else if (h.kind === 'node') {
      const n = this.sim.nodeById(h.id);
      if (n && n.amount > 0) {
        this.view.setHoverCard(nodeRoleCard(n.kind, n.amount), n.cx + 1, n.cz + 1);
        this.view.showRangeRing(0, 0, 0);
        return;
      }
    } else if (h.kind === 'feature') {
      const f = this.sim.featureById(h.id);
      if (f?.active) {
        this.view.setHoverCard(featureRoleCard(f.kind, this.sim.map.mapId), h.x, h.z);
        this.view.showRangeRing(0, 0, 0);
        return;
      }
    } else if (h.kind === 'obelisk') {
      const card = obeliskRoleCard(this.sim.obelisk, this.sim.rival);
      this.view.setHoverCard(card, this.sim.obelisk.x, this.sim.obelisk.z, Math.abs(this.sim.obelisk.charge) / 100);
      this.view.showRangeRing(this.sim.obelisk.x, this.sim.obelisk.z, 4.5, card.accent);
      return;
    }
    this.view.setHoverCard(null);
    this.view.showRangeRing(0, 0, 0);
  }

  private consumeEvents(): void {
    for (const event of this.sim.events) {
      if (event.type === 'attack') {
        const visible =
          event.owner === 0 ||
          this.sim.cellVisible(0, event.x, event.z) ||
          this.sim.cellVisible(0, event.tx, event.tz);
        if (visible) {
          if (event.tag && !event.secondary && this.sim.time - this.lastCombatTagAt >= 1.1) {
            this.lastCombatTagAt = this.sim.time;
            const tagColor =
              event.tag === 'SIEGE!'
                ? '#b48cff'
                : event.tag === 'CHAIN!'
                  ? '#7dff9b'
                  : event.tag === 'COMBO!'
                    ? '#7ef0e4'
                    : '#ffe066';
            this.view.addCallout(event.tx, event.tz, event.tag, tagColor);
          }
          const skin = event.kind === 'warden' ? 'aegis' : skinForOwner(event.owner, this.sim.rival);
          const voice = weaponVoice(event.kind, skin);
          const tracer = tracerColor(skin, voice);
          if (event.kind === 'prism') {
            this.view.addBeam(event.x, event.z, event.tx, event.tz, event.owner, !!event.secondary, skin);
            this.view.addWave(event.tx, event.tz, event.secondary ? 0.45 : 0.72, tracer, 0.26);
            this.view.addBurst(event.tx, event.tz, event.secondary ? 4 : 8, tracer, 2.2, 0.55);
            if (!event.secondary) {
              this.view.addMuzzle(event.x, event.z, tracer);
              this.sfx.shot(this.cueAt(event.tx, event.tz), voice);
            }
          } else if (event.kind === 'warden') {
            this.view.addBeam(event.x - 0.14, event.z, event.tx, event.tz, event.owner, false, 'aegis');
            this.view.addBeam(event.x + 0.14, event.z, event.tx, event.tz, event.owner, true, 'aegis');
            this.view.addWave(event.tx, event.tz, 0.78, tracer, 0.28);
            this.view.addBurst(event.tx, event.tz, 8, '#f0c56a', 2.4, 0.6);
            this.view.addMuzzle(event.x, event.z, tracer);
            this.sfx.shot(this.cueAt(event.tx, event.tz), 'crystal');
            if (event.owner === 0) this.feel('hit');
          } else if (event.kind === 'bastion') {
            const slamColor = event.focused ? '#ffe066' : tracer;
            this.view.addWave(event.tx, event.tz, 1.95, slamColor, 0.4);
            this.view.addWave(event.tx, event.tz, 0.78, '#ffffff', 0.22);
            this.view.addScar(event.tx, event.tz, 1.5, '#241a18', 130);
            this.view.addBurst(event.tx, event.tz, 14, slamColor, 3.1, 0.95);
            this.sfx.shot(this.cueAt(event.tx, event.tz), voice);
          } else if (event.kind === 'rampart') {
            this.view.addWave(event.tx, event.tz, 0.86, event.focused ? '#ffe066' : tracer, 0.24);
            this.view.addBurst(event.tx, event.tz, 6, tracer, 2.1, 0.45);
            this.sfx.shot(this.cueAt(event.tx, event.tz), voice);
            if (event.owner === 0) this.feel('hit');
          } else {
            const kiln = this.sim.kilnOf(event.owner);
            if (event.ranged) {
              this.view.addBolt(event.x, event.z, event.tx, event.tz, event.owner, !!event.focused, kiln, skin);
              this.view.addMuzzle(event.x, event.z, tracer);
              this.view.addBurst(event.tx, event.tz, 5, tracer, 2.4, 0.4);
            } else {
              this.view.addBurst(event.tx, event.tz, 4, tracer, 1.6, 0.35);
            }
            if (event.focused) this.view.addWave(event.tx, event.tz, 0.44, '#ffe066', 0.18);
            this.sfx.shot(this.cueAt(event.tx, event.tz), voice);
            if (event.owner === 0) this.feel('hit');
          }
        }
      } else if (event.type === 'focusMark' && event.owner === 0) {
        this.view.addWave(event.x, event.z, 1.35, '#ff9d73', 0.32);
        this.view.addCallout(event.x, event.z, 'FOCUS VOLLEY!', '#ffe066');
        this.sfx.ready();
        this.note('Focus mark locked — group volley active');
      } else if (event.type === 'featureClaimed' && event.owner === 0) {
        const fStyle = biomeFeatureStyle(this.sim.map.mapId, event.kind);
        this.view.addWave(event.x, event.z, 1.15, fStyle.color, 0.34);
        const callout =
          event.kind === 'warden'
            ? event.mode === 'harvest'
              ? 'AEGIS AWAKENED!'
              : '+60 SHARD'
            : event.kind === 'bloom'
              ? '+25 FLUX'
              : '+35 SHARD';
        this.view.addCallout(event.x, event.z, callout, fStyle.color);
        this.sfx.ready();
        const verb = event.mode === 'harvest' ? (event.kind === 'warden' ? 'restored — Aegis Warden joined!' : 'harvested') : 'salvaged';
        this.note(`${fStyle.label} ${verb}`);
      } else if (event.type === 'featureReset') {
        if (this.sim.cellVisible(0, event.x, event.z)) {
          this.view.addPing(event.x, event.z);
        }
      } else if (event.type === 'death') {
        if (event.owner === 0 || this.sim.cellVisible(0, event.x, event.z)) {
          const isHall =
            event.kind === 'foundry' ||
            event.kind === 'armory' ||
            event.kind === 'waystation' ||
            event.kind === 'spire';
          const r = isHall ? 2.1 : 0.85;
          const liv = this.liveries[event.owner];
          const deadSkin = skinForOwner(event.owner, this.sim.rival);
          const shardHex = deadSkin === 'varn' ? '#3ddc7a' : deadSkin === 'aegis' ? '#f0c56a' : liv.color;
          const waveHex = deadSkin === 'varn' ? '#7dff9a' : deadSkin === 'aegis' ? '#ffe2a8' : liv.bolt;
          this.view.addWave(event.x, event.z, r, waveHex, 0.42);
          this.view.addScar(event.x, event.z, isHall ? 2.2 : 0.7, isHall ? '#18141a' : '#262024', isHall ? 180 : 95);
          this.view.addBurst(event.x, event.z, isHall ? 24 : 10, shardHex, isHall ? 3.8 : 2.5, isHall ? 1.2 : 0.85);
          if (isHall) {
            this.view.addBurst(event.x, event.z, 12, event.owner === 0 ? liv.lumenHull : liv.umbraHull, 3.2, 1.1);
          }
        }
      } else if (event.type === 'gather' && event.owner === 0) this.sfx.gather();
      else if (event.type === 'deliver' && event.owner === 0) {
        if (isRelicKind(event.kind)) {
          const color = event.kind === 'prism' ? '#7dff9b' : event.kind === 'geode' ? '#b48cff' : '#ffe066';
          this.view.addCallout(event.x, event.z, `+1 ${RESOURCE_LABEL[event.kind].toUpperCase()}`, color);
          this.note(`Secured ${RESOURCE_LABEL[event.kind]}!`);
          this.sfx.ready();
        } else {
          const color = event.kind === 'shard' ? '#7ef0e4' : event.kind === 'flux' ? '#ff7ad9' : '#ffb84d';
          this.view.addCallout(event.x, event.z, `+${event.amount} ${RESOURCE_LABEL[event.kind].slice(0, 6).toUpperCase()}`, color);
        }
      } else if (event.type === 'relicSpawn') {
        this.note(`${RESOURCE_LABEL[event.kind]} appeared on the shard!`);
        this.sfx.relicSpawn(this.cueAt(event.x, event.z));
        this.view.addPing(event.x, event.z);
        this.view.addCallout(event.x, event.z, `${RESOURCE_LABEL[event.kind].toUpperCase()}!`, '#ffe066');
      } else if (event.type === 'courierIdle' && event.owner === 0) this.note('Rigger idle — assign a resource node');
      else if (event.type === 'contact' && event.owner === 0) this.view.addContact(event.x, event.z);
      else if (event.type === 'underAttack') {
        this.view.addContact(event.x, event.z);
        this.note(`${factionName(1, this.sim.rival)} is pressing the claim`);
        this.sfx.alarm(this.cueAt(event.x, event.z));
        this.feel('alarm');
      } else if (event.type === 'kilnLit' && event.owner === 0) {
        this.hud.setDoctrinePowerLabel(doctrinePowerShort(event.fire));
      } else if (event.type === 'kilnLit' && event.owner === 1) {
        const who = factionShort(1, this.sim.rival).toUpperCase();
        const line =
          event.fire === 'lance'
            ? `${factionName(1, this.sim.rival)} locked Breach — watch for rifle troops and railguns!`
            : `${factionName(1, this.sim.rival)} locked Bulwark — brace for the heavy line!`;
        this.view.addCallout(event.x, event.z, event.fire === 'lance' ? `${who}: BREACH` : `${who}: BULWARK`, '#ff9d73');
        this.note(line);
      } else if (event.type === 'aiPush') {
        this.view.addContact(event.x, event.z);
        this.view.addPing(event.x, event.z);
        this.view.addWave(event.x, event.z, 4.6, '#b48cff', 0.85);
        this.view.addBurst(event.x, event.z, 12, '#b48cff', 2.4, 0.9);
        const who = factionShort(1, this.sim.rival).toUpperCase();
        const waveTag =
          event.temperament === 'scout'
            ? `${who} RAID ${event.wave}!`
            : event.temperament === 'siege'
              ? `${who} SIEGE ${event.wave}!`
              : `${who} WAVE ${event.wave}!`;
        this.view.addCallout(event.x, event.z, waveTag, rivalHornColor(this.sim.rival));
        this.note(`${factionName(1, this.sim.rival)} (${AI_TEMPERAMENT_LABEL[event.temperament]}) launching wave ${event.wave}!`);
        this.sfx.rivalHorn(this.cueAt(event.x, event.z), skinForOwner(1, this.sim.rival));
        this.feel('alarm');
      } else if (event.type === 'obeliskClaimed') {
        const mine = event.owner === 0;
        this.view.addWave(event.x, event.z, 2.2, mine ? '#ffe066' : '#b48cff', 0.45);
        this.view.addCallout(event.x, event.z, mine ? 'CORE CLAIMED!' : `${factionShort(1, this.sim.rival).toUpperCase()} CORE!`, mine ? '#ffe066' : rivalHornColor(this.sim.rival));
        this.note(mine ? 'Fusion Core claimed — +10% squad damage and periodic surges!' : `${factionName(1, this.sim.rival)} claimed the Fusion Core!`);
        if (mine) this.sfx.ready(this.cueAt(event.x, event.z));
        else this.sfx.alarm(this.cueAt(event.x, event.z));
      } else if (event.type === 'obeliskSurge' && event.owner === 0) {
        this.view.addWave(event.x, event.z, 1.8, '#ffe066', 0.4);
        this.view.addCallout(event.x, event.z, 'CORE SURGE +45C +25F!', '#ffe066');
        this.sfx.ready(this.cueAt(event.x, event.z));
      } else if (event.type === 'dropBeacon' && event.owner === 0) {
        this.view.phase2.plantBeacon(event.x, event.z);
        this.view.phase2.launchPod(event.x, event.z);
        this.view.addCallout(event.x, event.z, 'DROP BEACON', '#ffb14a');
        this.sfx.beaconToss();
      } else if (event.type === 'dropImpact' && event.owner === 0) {
        this.view.plantDropBeacon(event.x, event.z);
        this.view.addCallout(event.x, event.z, `REINFORCE x${event.count}`, '#ffe08a');
        this.note(`Drop-pod landed — ${event.count} reinforcements`);
        this.sfx.dropImpact(this.cueAt(event.x, event.z));
        this.feel('ready');
      } else if (event.type === 'railBarrage' && event.owner === 0) {
        this.view.phase4.triggerRailBarrage(event.x, event.z, this.sim.sampleHeight(event.x, event.z));
        this.view.addBurst(event.x, event.z, 16, '#ff6b4a', 4.2, 1.0);
        this.view.addCallout(event.x, event.z, event.hits > 0 ? `RAIL BARRAGE (${event.hits} HIT)` : 'RAIL BARRAGE', '#ff9f66');
        this.note(`Rail Barrage fired — ${event.hits} target${event.hits === 1 ? '' : 's'} hit`);
        this.sfx.railBarrage(this.cueAt(event.x, event.z));
        this.feel('command');
      } else if (event.type === 'aegisDome' && event.owner === 0) {
        this.view.addWave(event.x, event.z, event.radius * 0.45, '#7ef0e4', 0.8);
        this.view.addCallout(event.x, event.z, 'AEGIS DOME!', '#7ef0e4');
        this.note('Aegis Dome online — 35% damage reduction & repair (10s)');
        this.sfx.aegisDome(this.cueAt(event.x, event.z));
        this.feel('ready');
      } else if (event.type === 'tetherLinked' && event.owner === 0) {
        this.view.addWave(event.x, event.z, 2.2, '#7ef0e4', 0.65);
        this.view.addCallout(event.x, event.z, 'TETHER LINKED!', '#7ef0e4');
        this.note('Tether bridge linked — flank crossing open');
        this.sfx.tetherLock(this.cueAt(event.x, event.z));
        this.feel('ready');
      } else if (event.type === 'tunnelWarning') {
        this.view.addWave(event.targetX, event.targetZ, 2.0, '#45f086', 0.75);
        this.view.addCallout(event.targetX, event.targetZ, 'TUNNEL ALERT!', '#45f086');
        this.note('Brood tunneling detected — tilt under deck or check minimap');
        this.sfx.tunnelRumble(this.cueAt(event.x, event.z));
        this.feel('tunnel', this.nearestHandToMap(event.x, event.z));
      } else if (event.type === 'tunnelBreach') {
        this.view.addWave(event.x, event.z, 2.6, '#45f086', 0.8);
        this.view.addBurst(event.x, event.z, 12, '#45f086', 3.0, 0.9);
        this.view.addCallout(event.x, event.z, 'BROOD BREACH!', '#45f086');
        this.note(`Brood tunnel surfaced — ${event.count} Raiders!`);
        this.sfx.tunnelRumble(this.cueAt(event.x, event.z));
        this.feel('tunnel', this.nearestHandToMap(event.x, event.z));
      } else if (event.type === 'scanFlare' && event.owner === 0) {
        this.view.addWave(event.x, event.z, 3.2, '#ffe066', 0.55);
        this.view.addPing(event.x, event.z);
        this.view.addCallout(event.x, event.z, 'SCAN FLARE!', '#ffe066');
      } else if (event.type === 'overcharge' && event.owner === 0) {
        this.view.addWave(event.x, event.z, 4.2, '#ffe066', 0.5);
        this.view.addWave(event.x, event.z, 2.2, '#7ef0e4', 0.35);
        this.view.addCallout(event.x, event.z, 'OVERCHARGE!', '#ffe066');
      } else if (event.type === 'buildComplete' && event.owner === 0) {
        const label = BUILDING_STATS[event.kind].label;
        const needsKiln = event.kind === 'armory' && !this.sim.kilnOf(0);
        this.view.addCallout(
          event.x,
          event.z,
          needsKiln ? 'PICK BREACH OR BULWARK!' : `${label.toUpperCase()} READY!`,
          needsKiln ? '#ffe066' : '#7ef0e4',
        );
        if (needsKiln && this.selected.size === 0) {
          const armory = this.sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'armory' && b.buildLeft <= 0);
          if (armory) this.selected = new Set([armory.id]);
        }
        this.note(
          needsKiln
            ? 'Armory ready — select to lock Breach or Bulwark!'
            : `${label} ready!`,
        );
        this.sfx.ready(this.cueAt(event.x, event.z));
        this.feel('ready');
      } else if (event.type === 'trainComplete' && event.owner === 0) {
        this.view.addCallout(event.x, event.z, `${UNIT_STATS[event.kind].label.toUpperCase()} READY`, '#ffe066');
        this.sfx.ready(this.cueAt(event.x, event.z));
        this.feel('ready');
      }
      else if (event.type === 'win') {
        if (event.winner === 0) {
          recordBiomeWin(this.mapId, this.sim.time, this.aiTemperament);
          if (this.activeDailyDate) {
            recordDailyWin(this.activeDailyDate, this.sim.time);
          }
          if (this.activeTrial) {
            recordTrialClear(this.activeTrial.id);
            const nxt = nextTrial(this.activeTrial.id);
            this.note(
              nxt
                ? `${this.activeTrial.title} cleared! Next unlocked: ${nxt.title}`
                : 'Frontier Trials complete — all 5 trials mastered!',
            );
          }
          const circuit = circuitProgress();
          this.view.setGrandGlasswright(circuit.mastered);
          if (circuit.mastered) {
            this.note('Frontier Marshal — all 6 shards mastered! Golden tabletop trim unlocked.');
          }
          this.sfx.win();
        } else {
          this.sfx.lose();
        }
      }
    }
  }

  private hasSelectedUnit(): boolean {
    for (const id of this.selected) {
      const unit = this.sim.unitById(id);
      if (unit?.alive && unit.owner === 0) return true;
    }
    return false;
  }

  private playerUnits(): number[] {
    return [...this.selected].filter((id) => {
      const unit = this.sim.unitById(id);
      return !!unit && unit.alive && unit.owner === 0;
    });
  }

  private owns(hit: PickHit): boolean {
    return (hit.kind === 'unit' || hit.kind === 'building') && hit.owner === 0;
  }

  private alive(id: number): boolean {
    return !!this.sim.unitById(id)?.alive || !!this.sim.buildingById(id)?.alive;
  }

  private grabbed(pulse: ActionPulse): boolean {
    return pulse.index !== undefined && this.grabIds.has(pulse.index);
  }

  private focusHome(): void {
    const foundry = this.sim.buildings.find((building) => building.alive && building.owner === 0 && building.kind === 'foundry');
    if (!foundry) return;
    this.focusMap(foundry.cx + 1.5, foundry.cz + 1.5);
  }

  togglePause(): void {
    this.pauseMatch = !this.pauseMatch;
    this.onPauseChange?.(this.pauseMatch);
    this.hud.setPause(this.pauseMatch);
  }

  startTraining(sceneId: string): void {
    if (this.training?.active) return;
    if (sceneId.startsWith('field:')) {
      const target = this.activeFieldTarget();
      const id = sceneId.slice(6);
      if (target && isFieldDrillId(id)) {
        this.startFieldDrill({ ...target, drillId: id });
      } else if (target) {
        this.startFieldDrill(target);
      }
      return;
    }
    const building = this.finishedHall() ?? this.pointedHall();
    if (!building) {
      const target = this.activeFieldTarget();
      if (target && target.cooldown <= 0) {
        this.startFieldDrill(target);
        return;
      }
      this.note('Select a finished building or point at a bloom, vein, relic, or landmark.');
      return;
    }
    if (scenesForBuilding(building.kind).length === 0) {
      this.note(`${BUILDING_STATS[building.kind].label} is automated — workshop a Command Rig, Armory, Forward Outpost, or Auto-Turret.`);
      return;
    }
    if (building.boostCooldown > 0) {
      this.note(`Crew is resting (${Math.ceil(building.boostCooldown)}s).`);
      return;
    }
    this.sfx.resume();
    this.sfx.select(); this.feel('select');
    if (this.training) {
      this.training.enter(building.id, building.kind, sceneId, { mapId: this.sim.map.mapId });
    } else {
      void this.loadTraining().then((inst) => {
        if (!inst.active && building.alive && building.boostCooldown <= 0) {
          inst.enter(building.id, building.kind, sceneId, { mapId: this.sim.map.mapId });
        }
      });
    }
  }

  startFieldDrill(target: FieldDrillTarget): void {
    if (this.training?.active) return;
    if (target.cooldown > 0) {
      this.note(`${target.title} cooling (${Math.ceil(target.cooldown)}s).`);
      return;
    }
    this.sfx.resume();
    this.sfx.select();
    this.feel('select');
    if (this.training) {
      this.training.enterField(target, this.sim.map.mapId);
    } else {
      void this.loadTraining().then((inst) => {
        if (!inst.active) inst.enterField(target, this.sim.map.mapId);
      });
    }
  }

  private activeFieldTarget(): FieldDrillTarget | null {
    const src = this.hoveredFieldTarget;
    if (!src) return null;
    return { ...src, cooldown: this.sim.fieldTargetCooldown(src.targetKind, src.targetId) };
  }

  private refreshFieldTarget(dt: number, presenting: boolean): FieldDrillTarget | null {
    if (this.build !== null || this.menu.open || this.targetPower !== null) {
      this.hoveredFieldTarget = null;
      this.hoveredFieldDecay = 0;
      return null;
    }
    const overFriendlyHall =
      this.hover?.kind === 'building' &&
      (() => {
        const b = this.sim.buildingById(this.hover!.id);
        return !!b && b.alive && b.owner === 0 && b.buildLeft <= 0 && scenesForBuilding(b.kind).length > 0;
      })();
    const pt = this.hover && !overFriendlyHall ? { x: this.hover.x, z: this.hover.z } : null;
    const found = pt ? this.findFieldTargetAt(pt.x, pt.z, presenting ? 2.6 : 2.0) : null;
    if (found) {
      this.hoveredFieldTarget = found;
      this.hoveredFieldDecay = 2.4;
      this.hoveredHallId = null;
      this.hoveredHallDecay = 0;
    } else if (this.hoveredFieldDecay > 0) {
      this.hoveredFieldDecay -= dt;
      if (this.hoveredFieldDecay <= 0) this.hoveredFieldTarget = null;
    }
    return this.activeFieldTarget();
  }

  private refreshPointedHall(dt: number, presenting: boolean): Building | null {
    if (!presenting || this.build !== null || this.menu.open || this.targetPower !== null) {
      this.hoveredHallId = null;
      this.hoveredHallDecay = 0;
      return null;
    }
    let latched = false;
    if (this.hover?.kind === 'building') {
      const b = this.sim.buildingById(this.hover.id);
      if (b && b.alive && b.owner === 0 && b.buildLeft <= 0 && scenesForBuilding(b.kind).length > 0) {
        this.hoveredHallId = b.id;
        this.hoveredHallDecay = 2.4;
        this.hoveredFieldTarget = null;
        this.hoveredFieldDecay = 0;
        latched = true;
      }
    }
    if (!latched && this.hoveredHallDecay > 0) {
      this.hoveredHallDecay -= dt;
      if (this.hoveredHallDecay <= 0) this.hoveredHallId = null;
    }
    return this.pointedHall();
  }

  private pointedHall(): Building | null {
    if (this.hoveredHallId === null) return null;
    const b = this.sim.buildingById(this.hoveredHallId);
    if (!b || !b.alive || b.owner !== 0 || b.buildLeft > 0 || scenesForBuilding(b.kind).length === 0) return null;
    return b;
  }

  private findFieldTargetAt(x: number, z: number, radius: number): FieldDrillTarget | null {
    const r2 = radius * radius;
    const within = (tx: number, tz: number) => (tx - x) ** 2 + (tz - z) ** 2 <= r2;

    for (const t of this.sim.tunnels) {
      if (t.active && within(t.x, t.z)) {
        const m = fieldDrillMeta('field-seismic-stakes')!;
        return { drillId: m.id, title: m.title, targetKind: 'tunnel', targetId: t.id, label: 'Brood Tunnel', x: t.x, z: t.z, cooldown: this.sim.fieldTargetCooldown('tunnel', t.id) };
      }
    }
    for (const feat of this.sim.features) {
      if (!feat.active) continue;
      const fx = feat.cx + 0.5;
      const fz = feat.cz + 0.5;
      if (!within(fx, fz)) continue;
      if (feat.kind === 'warden') {
        const m = fieldDrillMeta('field-splice-warden')!;
        return { drillId: m.id, title: m.title, targetKind: 'feature', targetId: feat.id, label: 'Dormant Warden', x: fx, z: fz, cooldown: this.sim.fieldTargetCooldown('feature', feat.id) };
      }
      if (feat.kind === 'bloom') {
        const m = fieldDrillMeta('field-cut-bloom')!;
        return { drillId: m.id, title: m.title, targetKind: 'feature', targetId: feat.id, label: 'Overgrowth Bloom', x: fx, z: fz, cooldown: this.sim.fieldTargetCooldown('feature', feat.id) };
      }
      if (feat.kind === 'beetle') {
        const m = fieldDrillMeta('field-seismic-stakes')!;
        return { drillId: m.id, title: m.title, targetKind: 'feature', targetId: feat.id, label: 'Carapace Pack', x: fx, z: fz, cooldown: this.sim.fieldTargetCooldown('feature', feat.id) };
      }
    }
    for (const node of this.sim.nodes) {
      if (node.amount <= 0) continue;
      const nx = node.cx + 1;
      const nz = node.cz + 1;
      if (!within(nx, nz)) continue;
      if (isRelicKind(node.kind)) {
        const m = fieldDrillMeta('field-cipher-relic')!;
        return { drillId: m.id, title: m.title, targetKind: 'node', targetId: node.id, label: node.kind === 'prism' ? 'Prism Relic' : 'Geode Relic', x: nx, z: nz, cooldown: this.sim.fieldTargetCooldown('node', node.id) };
      }
      if (node.kind === 'flux') {
        const m = fieldDrillMeta('field-tap-vent')!;
        return { drillId: m.id, title: m.title, targetKind: 'node', targetId: node.id, label: 'Fuel Vent', x: nx, z: nz, cooldown: this.sim.fieldTargetCooldown('node', node.id) };
      }
      const drillId = node.id % 2 === 0 ? 'field-dig-cache' : 'field-plant-charges';
      const m = fieldDrillMeta(drillId)!;
      return { drillId: m.id, title: m.title, targetKind: 'node', targetId: node.id, label: node.kind === 'shard' ? 'Crystal Vein' : 'Alloy Seam', x: nx, z: nz, cooldown: this.sim.fieldTargetCooldown('node', node.id) };
    }
    for (const bridge of this.sim.tethers) {
      if (bridge.linked) continue;
      if (within(bridge.ax, bridge.az) || within(bridge.bx, bridge.bz)) {
        const bx = within(bridge.ax, bridge.az) ? bridge.ax : bridge.bx;
        const bz = within(bridge.ax, bridge.az) ? bridge.az : bridge.bz;
        const m = fieldDrillMeta('field-weld-tether')!;
        return { drillId: m.id, title: m.title, targetKind: 'tether', targetId: bridge.id, label: 'Tether Anchor', x: bx, z: bz, cooldown: this.sim.fieldTargetCooldown('tether', bridge.id) };
      }
    }
    if (within(this.sim.obelisk.x, this.sim.obelisk.z)) {
      const m = fieldDrillMeta('field-cipher-relic')!;
      return { drillId: m.id, title: m.title, targetKind: 'obelisk', targetId: 1, label: 'Fusion Core', x: this.sim.obelisk.x, z: this.sim.obelisk.z, cooldown: this.sim.fieldTargetCooldown('obelisk', 1) };
    }
    for (let i = 0; i < this.sim.map.sites.props.length; i++) {
      const site = this.sim.map.sites.props[i]!;
      if (!within(site.x, site.z)) continue;
      const drillId = drillForLandmark(this.sim.map.mapId);
      const m = fieldDrillMeta(drillId)!;
      return { drillId: m.id, title: m.title, targetKind: 'landmark', targetId: i + 1, label: 'Shard Landmark', x: site.x, z: site.z, cooldown: this.sim.fieldTargetCooldown('landmark', i + 1) };
    }
    return null;
  }

  private finishedHall() {
    if (this.selected.size !== 1) return null;
    const id = [...this.selected][0];
    const building = this.sim.buildingById(id);
    if (!building || !building.alive || building.owner !== 0 || building.buildLeft > 0) return null;
    return building;
  }

  private padViews() {
    const foundry = this.sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'foundry');
    if (!foundry) return [];
    const kinds = ['armory', 'waystation', 'spire'] as const;
    const pads = [];
    for (const kind of kinds) {
      const preferX = kind === 'spire' ? foundry.cx + 4 : foundry.cx + 1;
      const preferZ = kind === 'spire' ? foundry.cz + 4 : foundry.cz + 1;
      const spot = this.sim.findBuildSite(0, kind, preferX, preferZ);
      if (!spot) continue;
      const stat = BUILDING_STATS[kind];
      const tx = spot.x + Math.floor(stat.w / 2) + 0.5;
      const tz = spot.z + Math.floor(stat.h / 2) + 0.5;
      const ty = this.sim.sampleHeight(tx, tz);
      const world = this.view.worldPoint(tx, ty, tz);
      pads.push({
        kind,
        cx: spot.x,
        cz: spot.z,
        world: { x: world.x, y: world.y, z: world.z },
        screen: this.screenOf(tx, ty, tz),
      });
    }
    return pads;
  }

  /** Put the listener on the current head, desktop orbit or headset pose. */
  private placeEars(): void {
    this.camera.updateMatrixWorld();
    this.camera.getWorldPosition(_ear);
    this.camera.getWorldDirection(_earForward);
    _earUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.sfx.follow(_ear.x, _ear.y, _ear.z, _earForward.x, _earForward.y, _earForward.z, _earUp.x, _earUp.y, _earUp.z);
  }

  /** A mesa cell, in the same world space as the head. */
  private cueAt(x: number, z: number) {
    const world = this.view.worldPoint(x, 0.45, z);
    return { x: world.x, y: world.y, z: world.z, cellX: x, cellZ: z };
  }

  private focusMap(x: number, z: number): void {
    this.desktop.target.copy(this.view.worldPoint(x, 0.3, z));
  }

  private stepSim(dt: number): void {
    if (!this.pauseAi) this.ai.update(this.sim, dt);
    this.sim.update(dt);
    if (this.strikeOnce && this.sim.winner === null) {
      this.strikeOnce = false;
      const foundry = this.sim.buildings.find((building) => building.alive && building.owner === 0 && building.kind === 'foundry');
      if (foundry) this.sim.debugEnemyHit(foundry.id, 80);
    }
    if (this.tunnelOnce && this.sim.winner === null) {
      this.tunnelOnce = false;
      this.sim.spawnBroodTunnel(12, 14, 12);
    }
    if (this.nickOnce && this.sim.winner === null) {
      this.nickOnce = false;
      const courier = this.sim.units.find((unit) => unit.alive && unit.owner === 0 && unit.kind === 'courier');
      if (courier) this.sim.debugEnemyHit(courier.id, 22);
    }
    this.consumeEvents();
  }

  private lookAtContact(): void {
    const flares = this.view.contacts();
    if (flares.length === 0) return;
    const latest = flares.reduce((best, flare) => (flare.life > best.life ? flare : best));
    if (this.renderer.xr.isPresenting) this.bringToGaze(latest.x, latest.z);
    else this.focusMap(latest.x, latest.z);
  }

  private cancelQueuedUnit(): void {
    const preferred = [...this.selected].find((id) => {
      const b = this.sim.buildingById(id);
      return !!b?.alive && b.owner === 0 && b.queue.length > 0;
    });
    const res = this.sim.cancelQueue(0, preferred);
    if (!res.ok) {
      this.note(res.reason ?? 'Nothing queued');
      return;
    }
    this.note(`Cancelled ${UNIT_STATS[res.kind!].label} — resources refunded`);
    this.sfx.select();
    this.feel('select');
  }

  private toggleUserPause(): void {
    if (this.sim.winner !== null) return;
    this.userPaused = !this.userPaused;
    this.hud.setMatchPaused(this.userPaused);
    this.note(this.userPaused ? 'Match paused — freely orbit, lean & inspect the mesa' : 'Match resumed');
    this.sfx.select();
    this.feel('select');
  }

  private triggerPatrolOrder(): void {
    const ids = this.playerUnits();
    if (!ids.length) {
      this.note('Select units first to set a patrol route');
      return;
    }
    this.build = null;
    this.buildMenuOpen = false;
    this.targetPower = this.targetPower === 'patrol' ? null : 'patrol';
    if (this.targetPower === 'patrol') {
      this.note('Click or trigger a point on the mesa to patrol back & forth');
    }
    this.sfx.select();
    this.feel('select');
  }

  private issuePatrolAt(x: number, z: number): void {
    this.targetPower = null;
    this.view.showRangeRing(0, 0, 0);
    const ids = this.playerUnits();
    if (!ids.length) return;
    this.sim.command(0, ids, { type: 'patrol', x, z });
    this.view.addPing(x, z);
    this.note(`Patrol route set for ${ids.length} unit${ids.length === 1 ? '' : 's'}`);
    this.sfx.command();
    this.feel('command');
  }

  private tickPhase2Input(snapshot: DeviceSnapshot): void {
    if (this.context() === 'menu' || this.context() === 'scene') return;
    for (const hand of snapshot.xr) {
      const clicked = !!hand.stickClickDown;
      if (clicked && !this.stickClickWas[hand.index]) this.toggleTrench();
      this.stickClickWas[hand.index] = !!hand.stickClick;
      if ((hand.gripDown || hand.fistDown) && this.hover && this.view.leverHit(this.hover.x, this.hover.z)) {
        this.leverPull = { hand: hand.index, x0: hand.position[0] };
      }
      if (this.leverPull && this.leverPull.hand === hand.index && (hand.gripUp || hand.fistUp)) {
        const dx = hand.position[0] - this.leverPull.x0;
        this.leverPull = null;
        if (Math.abs(dx) > 0.03) this.lockDoctrine(dx < 0 ? 'lance' : 'plate');
        else this.throwDoctrineLever();
      }
      // Physical VR grip-pull tether anchor to anchor
      if ((hand.gripDown || hand.fistDown) && this.hover) {
        const anchor = tetherAnchorHit(this.sim.tethers, this.hover.x, this.hover.z, 2.4);
        if (anchor) {
          this.tetherGrip = { hand: hand.index, bridgeId: anchor.bridge.id, end: anchor.end, x: anchor.x, z: anchor.z };
        }
      }
      if (this.tetherGrip && this.tetherGrip.hand === hand.index && (hand.gripUp || hand.fistUp)) {
        const grip = this.tetherGrip;
        this.tetherGrip = null;
        if (this.hover) {
          const dest = tetherAnchorHit(this.sim.tethers, this.hover.x, this.hover.z, 3.0);
          if (dest && dest.bridge.id === grip.bridgeId && dest.end !== grip.end) {
            this.linkTetherBridge(grip.bridgeId);
          }
        }
      }
    }
    const pinching = snapshot.xr.filter((hand) => hand.pinch).length >= 2;
    if (pinching && !this.pinchDiveWas) this.toggleTrench();
    this.pinchDiveWas = pinching;
  }

  private updateBeaconPreview(): void {
    if (this.targetPower !== 'drop' || !this.hover) {
      if (this.targetPower !== 'drop') this.view.showBeaconToss({ x: 0, z: 0 }, null);
      return;
    }
    const from = this.beaconTossOrigin();
    this.view.showBeaconToss(from, { x: this.hover.x, z: this.hover.z }, this.renderer.xr.isPresenting ? from : null);
  }

  private beaconTossOrigin(): MapPoint {
    const foundry = this.sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'foundry');
    if (foundry) return { x: foundry.cx + 1.5, z: foundry.cz + 1.5 };
    return { x: 6, z: 6 };
  }

  private collectArcStroke(): void {
    const buttons = this.desktop.heldButtons();
    const xrHeld = this.pointers.some((hand) => hand.trigger || hand.pinch);
    const startOnSquad = this.hover?.kind === 'unit' && this.selected.has(this.hover.id);
    if (!this.arcDrawing && xrHeld && startOnSquad && this.playerUnits().length) this.arcDrawing = true;
    const held = buttons.left || buttons.right || xrHeld;
    if ((this.arcArmed || this.arcDrawing) && held && this.hover) {
      this.arcDrawing = true;
      const last = this.arcStroke[this.arcStroke.length - 1];
      if (!last || Math.hypot(this.hover.x - last.x, this.hover.z - last.z) > 0.35) {
        this.arcStroke.push({ x: this.hover.x, z: this.hover.z });
      }
      if (this.arcStroke.length >= 2) this.view.showAttackArc(this.arcStroke);
    }
    if (this.arcDrawing && !held && this.arcStroke.length >= 2) this.finishArcDraw();
  }

  private finishArcDraw(): boolean {
    if (!this.arcArmed && !this.arcDrawing) return false;
    const path = simplifyArc(this.arcStroke);
    this.arcDrawing = false;
    this.arcStroke = [];
    this.arcArmed = false;
    if (path.length < 2) {
      this.view.phase2.clearAttackArc();
      return true;
    }
    const ids = this.playerUnits();
    const result = this.sim.commandArc(0, ids, path);
    if (!result.ok) {
      this.note(result.reason ?? 'Could not send the arc');
      return true;
    }
    this.view.showAttackArc(path, true);
    this.note(`Attack arc — ${ids.length} unit${ids.length === 1 ? '' : 's'}`);
    this.sfx.command();
    this.feel('command');
    return true;
  }

  private toggleTetherBridge(): void {
    this.tetherArmed = !this.tetherArmed;
    this.tetherFrom = null;
    if (this.tetherArmed) {
      this.build = null;
      this.buildMenuOpen = false;
      this.targetPower = null;
      this.arcArmed = false;
      this.note('Bridge — click/tap or pull one tether anchor to its pair (40 Crystal, 15 Fuel)');
    } else {
      this.view.phase3.showTetherPreview(null, null);
      this.note('Bridge tool stowed');
    }
    this.sfx.select();
    this.feel('select');
  }

  private pickTetherAnchorAt(x: number, z: number): void {
    const anchor = tetherAnchorHit(this.sim.tethers, x, z, 3.0);
    if (!anchor) {
      this.note('Aim closer to a glowing tether anchor pylon');
      return;
    }
    if (!this.tetherFrom || this.tetherFrom.bridgeId !== anchor.bridge.id) {
      this.tetherFrom = { bridgeId: anchor.bridge.id, end: anchor.end, x: anchor.x, z: anchor.z };
      this.note('Now select the matching anchor to link the bridge');
      this.sfx.select();
      this.feel('select');
      return;
    }
    if (this.tetherFrom.end === anchor.end) {
      this.note('Select the opposite anchor pylon on this span');
      return;
    }
    this.linkTetherBridge(anchor.bridge.id);
    this.tetherArmed = false;
    this.tetherFrom = null;
    this.view.phase3.showTetherPreview(null, null);
  }

  private linkTetherBridge(bridgeId: number): void {
    const result = this.sim.linkTether(0, bridgeId);
    if (!result.ok) {
      this.note(result.reason ?? 'Could not link tether bridge');
      return;
    }
    this.view.phase3.showTetherPreview(null, null);
  }

  private updateTetherPreview(): void {
    const src = this.tetherFrom ?? this.tetherGrip;
    if (!src || !this.hover) {
      this.view.phase3.showTetherPreview(null, null);
      return;
    }
    const sy = this.sim.sampleHeight(src.x, src.z);
    const ey = this.sim.sampleHeight(this.hover.x, this.hover.z);
    this.view.phase3.showTetherPreview({ x: src.x, y: sy, z: src.z }, { x: this.hover.x, y: ey, z: this.hover.z });
  }

  private cycleDeckFocus(): void {
    if (this.context() === 'menu' || this.context() === 'scene') return;
    const idx = DECK_CYCLE.indexOf(this.deckFocus);
    this.deckFocus = DECK_CYCLE[(idx + 1) % DECK_CYCLE.length]!;
    this.hud.setDeckFocusLabel(DECK_LABEL[this.deckFocus]);
    this.view.phase3.setDeckFocus(this.deckFocus, this.sim);
    if (this.deckFocus === 'under') {
      this.view.setLean(LEAN_UNDER);
      this.desktop.underView = true;
      if (!this.renderer.xr.isPresenting) {
        this.desktop.pitch = -0.08;
        this.desktop.dist = Math.max(this.desktop.dist, 2.35);
      }
      this.note('Underside hull view — inspect drifting sub-shards & Brood tunnel veins');
    } else {
      this.desktop.underView = false;
      if (this.deckFocus === 'all') {
        this.view.setLean(this.restingLean());
        if (!this.renderer.xr.isPresenting) this.desktop.pitch = Math.max(0.65, this.desktop.pitch);
        this.note('Full shard view');
      } else if (this.deckFocus === 'upper') {
        this.view.setLean(-0.22);
        this.note('Upper overlook focus');
      } else {
        this.view.setLean(0);
        this.note('Main deck focus');
      }
    }
    this.sfx.deckShift();
    this.feel('detent');
  }

  private nearestHandToMap(x: number, z: number): 'left' | 'right' | undefined {
    if (!this.pointers.length) return undefined;
    const world = this.view.worldPoint(x, this.sim.sampleHeight(x, z), z);
    let best: 'left' | 'right' | undefined;
    let bestD = Infinity;
    for (const p of this.pointers) {
      if (p.hand !== 'left' && p.hand !== 'right') continue;
      const d = Math.hypot(p.position[0] - world.x, p.position[1] - world.y, p.position[2] - world.z);
      if (d < bestD) {
        bestD = d;
        best = p.hand;
      }
    }
    return best;
  }

  private tickTunnelHaptics(dt: number): void {
    const active = this.sim.tunnels.find((t) => t.active);
    if (!active) {
      this.tunnelRumbleT = 0;
      return;
    }
    this.tunnelRumbleT -= dt;
    if (this.tunnelRumbleT <= 0) {
      this.tunnelRumbleT = 0.85;
      const hand = this.nearestHandToMap(active.x, active.z);
      if (hand) this.feel('tunnel', hand);
    }
  }

  private triggerDoctrinePower(): void {
    const blocked = this.sim.doctrinePowerBlock(0);
    if (blocked) {
      this.note(blocked);
      return;
    }
    if (this.targetPower === 'doctrine') {
      this.targetPower = null;
      this.note('Doctrine power stowed');
      return;
    }
    this.build = null;
    this.buildMenuOpen = false;
    this.arcArmed = false;
    this.tetherArmed = false;
    this.targetPower = 'doctrine';
    const fire = this.sim.kilnOf(0);
    this.note(fire === 'plate' ? 'Aegis Dome ready — click or tap to shield allies' : 'Rail Barrage ready — click or tap target zone');
    this.sfx.select();
    this.feel('select');
  }

  private castDoctrineAt(x: number, z: number): void {
    this.targetPower = null;
    const result = this.sim.castDoctrinePower(0, x, z);
    if (!result.ok) {
      this.note(result.reason ?? 'Doctrine power unavailable');
    }
  }

  private triggerDropBeacon(): void {
    const blocked = this.sim.dropBlock(0);
    if (blocked) {
      this.note(blocked);
      return;
    }
    if (this.targetPower === 'drop') {
      this.targetPower = null;
      this.view.showBeaconToss({ x: 0, z: 0 }, null);
      this.note('Beacon stowed');
      return;
    }
    this.build = null;
    this.buildMenuOpen = false;
    this.arcArmed = false;
    this.targetPower = 'drop';
    this.note('Toss the drop-pod beacon — click or tap the mesa');
    this.sfx.select();
    this.feel('select');
  }

  private castDropAt(x: number, z: number): void {
    this.targetPower = null;
    this.view.showBeaconToss({ x: 0, z: 0 }, null);
    const result = this.sim.castDropPod(0, x, z);
    if (!result.ok) {
      this.note(result.reason ?? 'Drop-pod unavailable');
      return;
    }
    this.note('Beacon planted — drop-pod inbound');
    this.sfx.beaconToss();
    this.feel('command');
  }

  private toggleArcDraw(): void {
    if (!this.playerUnits().length) {
      this.note('Select a squad to draw an attack arc');
      return;
    }
    this.arcArmed = !this.arcArmed;
    this.arcStroke = [];
    this.arcDrawing = false;
    this.targetPower = null;
    this.note(this.arcArmed ? 'Draw Arc — drag across the mesa, release to send' : 'Arc draw cancelled');
    this.sfx.select();
    this.feel('select');
  }

  private tryLeverAt(hit: PickHit): boolean {
    if (!this.view.leverHit(hit.x, hit.z)) return false;
    this.throwDoctrineLever(hit.x);
    return true;
  }

  private throwDoctrineLever(hitX?: number): void {
    const armory = this.sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'armory' && b.buildLeft <= 0);
    if (!armory) {
      this.note('Needs a finished Armory.');
      return;
    }
    const locked = this.sim.kilnOf(0);
    if (locked) {
      this.view.throwDoctrineLever(locked);
      this.sfx.leverClunk(this.cueAt(armory.cx + 1.5, armory.cz + 1.5));
      this.note('The doctrine is already locked.');
      this.feel('detent');
      return;
    }
    const mid = armory.cx + 1.5;
    const fire: KilnFire = hitX !== undefined ? (hitX < mid ? 'lance' : 'plate') : 'lance';
    this.lockDoctrine(fire);
  }

  private lockDoctrine(fire: KilnFire): void {
    const result = this.sim.chooseKiln(0, fire);
    this.view.throwDoctrineLever(result.ok ? fire : this.sim.kilnOf(0));
    const armory = this.sim.buildings.find((b) => b.alive && b.owner === 0 && b.kind === 'armory');
    this.sfx.leverClunk(armory ? this.cueAt(armory.cx + 1.5, armory.cz + 1.5) : undefined);
    this.feel('command');
    if (!result.ok) {
      this.note(result.reason ?? 'The doctrine stays');
      return;
    }
    this.note(fire === 'lance' ? 'Breach Doctrine locked. Rifle Troopers and Railgun Marksmen for the match.' : 'Bulwark Doctrine locked. Bulwarks and Siege Mechs for the match.');
  }

  private toggleTrench(): void {
    if (this.context() === 'menu' || this.context() === 'scene') return;
    if (this.trenchOn) {
      this.trenchOn = false;
      this.desktop.trench = false;
      if (this.trenchSaved) {
        this.trenchGoal = {
          yaw: this.trenchSaved.yaw,
          pitch: this.trenchSaved.pitch,
          dist: this.trenchSaved.dist,
          target: this.trenchSaved.target.clone(),
          tablePos: this.trenchSaved.tablePos.clone(),
          tableScale: this.trenchSaved.tableScale,
        };
      }
      this.note('Commander view');
    } else {
      this.trenchSaved = {
        yaw: this.desktop.yaw,
        pitch: this.desktop.pitch,
        dist: this.desktop.dist,
        target: this.desktop.target.clone(),
        tablePos: this.view.table.position.clone(),
        tableQuat: this.view.table.quaternion.clone(),
        tableScale: this.view.table.scale.x,
      };
      this.trenchOn = true;
      this.desktop.trench = true;
      this.trenchGoal = this.trenchPose();
      this.note('Trench view');
    }
    this.trenchBlend = 0;
    this.sfx.trenchDive();
    this.feel('select');
  }

  private trenchFocus(): { x: number; z: number } {
    const ids = this.playerUnits();
    if (ids.length) {
      let x = 0;
      let z = 0;
      let n = 0;
      for (const id of ids) {
        const unit = this.sim.unitById(id);
        if (!unit?.alive) continue;
        x += unit.x;
        z += unit.z;
        n++;
      }
      if (n) return { x: x / n, z: z / n };
    }
    if (this.hover) return { x: this.hover.x, z: this.hover.z };
    return { x: MAP_W / 2, z: MAP_H / 2 };
  }

  private trenchPose(): {
    yaw: number;
    pitch: number;
    dist: number;
    target: THREE.Vector3;
    tablePos: THREE.Vector3;
    tableScale: number;
  } {
    const focus = this.trenchFocus();
    const world = this.view.worldPoint(focus.x, this.sim.sampleHeight(focus.x, focus.z) + 0.35, focus.z);
    const tableScale = 0.16;
    const tablePos = this.view.table.position.clone();
    if (this.renderer.xr.isPresenting) {
      const head = this.renderer.xr.getCamera();
      head.getWorldPosition(_ear);
      head.getWorldDirection(_earForward);
      _earForward.y = 0;
      if (_earForward.lengthSq() < 1e-4) _earForward.set(0, 0, -1);
      else _earForward.normalize();
      const local = new THREE.Vector3(focus.x - MAP_W / 2, 0.2, focus.z - MAP_H / 2).multiplyScalar(tableScale);
      local.applyQuaternion(this.view.table.quaternion);
      tablePos.set(
        _ear.x + _earForward.x * 0.42 - local.x,
        Math.max(0.55, _ear.y - 0.18) - local.y,
        _ear.z + _earForward.z * 0.42 - local.z,
      );
    }
    return {
      yaw: this.desktop.yaw,
      pitch: 0.34,
      dist: 0.42,
      target: world,
      tablePos,
      tableScale,
    };
  }

  private updateTrench(dt: number): void {
    if (!this.trenchGoal) return;
    this.trenchBlend = Math.min(1, this.trenchBlend + dt / 0.55);
    if (!this.renderer.xr.isPresenting) {
      if (this.trenchBlend < 1) {
        this.desktop.yaw = this.trenchGoal.yaw;
        this.desktop.pitch += (this.trenchGoal.pitch - this.desktop.pitch) * Math.min(1, dt * 6);
        this.desktop.dist += (this.trenchGoal.dist - this.desktop.dist) * Math.min(1, dt * 6);
        this.desktop.target.lerp(this.trenchGoal.target, Math.min(1, dt * 6));
        return;
      }
      // Arrive, then leave the camera free so pan, orbit, and zoom still work at trench height.
      this.desktop.yaw = this.trenchGoal.yaw;
      this.desktop.pitch = this.trenchGoal.pitch;
      this.desktop.dist = this.trenchGoal.dist;
      this.desktop.target.copy(this.trenchGoal.target);
      if (!this.trenchOn) this.trenchSaved = null;
      this.trenchGoal = null;
      return;
    }
    if (this.trenchBlend < 1) {
      this.view.table.position.lerp(this.trenchGoal.tablePos, Math.min(1, dt * 5));
      const scale = this.view.table.scale.x + (this.trenchGoal.tableScale - this.view.table.scale.x) * Math.min(1, dt * 5);
      this.view.table.scale.setScalar(scale);
      if (this.trenchSaved) this.view.table.quaternion.copy(this.trenchSaved.tableQuat);
      return;
    }
    this.view.table.position.copy(this.trenchGoal.tablePos);
    this.view.table.scale.setScalar(this.trenchGoal.tableScale);
    if (this.trenchSaved) this.view.table.quaternion.copy(this.trenchSaved.tableQuat);
    if (!this.trenchOn) this.trenchSaved = null;
    this.trenchGoal = null;
  }

  private triggerScanPower(): void {
    if (this.sim.scanCooldown[0] > 0) {
      this.note(`Scan cooling (${Math.ceil(this.sim.scanCooldown[0])}s).`);
      return;
    }
    if (this.sim.players[0].cinder < 35) {
      this.note(`Need 35 ${RESOURCE_LABEL.cinder}.`);
      return;
    }
    if (this.targetPower === 'scan') {
      const ob = this.sim.obelisk;
      const tx = this.sim.cellVisible(0, ob.x, ob.z) ? MAP_W - 9 : ob.x;
      const tz = this.sim.cellVisible(0, ob.x, ob.z) ? MAP_H - 9 : ob.z;
      this.castScanAt(tx, tz);
      return;
    }
    this.build = null;
    this.buildMenuOpen = false;
    this.targetPower = 'scan';
    this.note('Aim Scan Flare — click mesa or minimap (or press 5 again to quick-cast)');
    this.sfx.select();
    this.feel('select');
  }

  private castScanAt(tx: number, tz: number): void {
    this.targetPower = null;
    this.view.showRangeRing(0, 0, 0);
    const res = this.sim.castScan(0, tx, tz);
    if (!res.ok) {
      this.note(res.reason ?? 'Scan unavailable');
      return;
    }
    this.note('Scan Flare — fog cleared for 12s!');
    this.sfx.ready(this.cueAt(tx, tz));
    this.feel('ready');
  }

  private triggerOverchargePower(): void {
    if (this.sim.overchargeCooldown[0] > 0) {
      this.note(`Overcharge cooling (${Math.ceil(this.sim.overchargeCooldown[0])}s).`);
      return;
    }
    if (this.sim.players[0].cinder < 45) {
      this.note(`Need 45 ${RESOURCE_LABEL.cinder}.`);
      return;
    }
    if (this.targetPower === 'overcharge') {
      const ids = this.playerUnits().filter((id) => this.sim.unitById(id)?.kind !== 'courier');
      const pool = ids.length
        ? ids.map((id) => this.sim.unitById(id)!).filter((u) => u?.alive)
        : this.sim.units.filter((u) => u.alive && u.owner === 0 && u.kind !== 'courier');
      if (!pool.length) {
        this.targetPower = null;
        this.note('Train combat units first');
        return;
      }
      let sx = 0;
      let sz = 0;
      for (const u of pool) {
        sx += u.x;
        sz += u.z;
      }
      this.castOverchargeAt(sx / pool.length, sz / pool.length);
      return;
    }
    this.build = null;
    this.buildMenuOpen = false;
    this.targetPower = 'overcharge';
    this.note('Aim Overcharge (6.5m) — click squad (or press 5 again to quick-cast)');
    this.sfx.select();
    this.feel('select');
  }

  private castOverchargeAt(cx: number, cz: number): void {
    this.targetPower = null;
    this.view.showRangeRing(0, 0, 0);
    const res = this.sim.castOvercharge(0, cx, cz);
    if (!res.ok) {
      this.note(res.reason ?? 'Overcharge unavailable');
      return;
    }
    this.note('Overcharge! Squad surged for 8s');
    this.sfx.ready(this.cueAt(cx, cz));
    this.feel('ready');
  }

  private lookAtRelic(): void {
    const relic = this.sim.nodes.find((n) => n.amount > 0 && isRelicKind(n.kind));
    if (relic) {
      const rx = relic.cx + 1;
      const rz = relic.cz + 1;
      if (this.renderer.xr.isPresenting) this.bringToGaze(rx, rz);
      else this.focusMap(rx, rz);
      this.view.addPing(rx, rz);
      this.sfx.select();
      return;
    }
    const warden = this.sim.features.find((f) => f.active && f.kind === 'warden');
    if (warden) {
      const wx = warden.cx + 0.5;
      const wz = warden.cz + 0.5;
      if (this.renderer.xr.isPresenting) this.bringToGaze(wx, wz);
      else this.focusMap(wx, wz);
      this.view.addPing(wx, wz);
      this.sfx.select();
    }
  }

  /** Slide the table so a map cell sits at the default gaze point. The head stays put. */
  private bringToGaze(x: number, z: number): void {
    const table = this.view.table;
    _proj.set(x - MAP_W / 2, 0, z - MAP_H / 2).multiplyScalar(table.scale.x);
    _proj.applyQuaternion(table.quaternion);
    table.position.x = -_proj.x;
    table.position.z = -0.45 - _proj.z;
  }

  private resetTable(): void {
    this.view.table.position.set(0, 0.92, -0.45);
    this.view.table.rotation.set(0, 0, 0);
    this.view.table.quaternion.identity();
    this.view.table.scale.setScalar(0.04);
    this.view.setLean(this.restingLean());
    this.desktop.yaw = 0.72;
    this.desktop.pitch = 0.96;
    this.desktop.dist = 1.7;
    this.desktop.target.set(0, 0.95, -0.45);
    this.desktop.trench = false;
    this.trenchOn = false;
    this.trenchBlend = 0;
    this.trenchSaved = null;
    this.trenchGoal = null;
  }

  screenPoint(x: number, y: number, z: number): { x: number; y: number } | null {
    return this.screenOf(x, y, z);
  }

  /** Screen point of a world-space position. Training props are already in world space. */
  projectWorld(x: number, y: number, z: number): { x: number; y: number } | null {
    if (this.renderer.xr.isPresenting) return null;
    this.camera.updateMatrixWorld();
    _proj.set(x, y, z);
    _proj.project(this.camera);
    if (_proj.z > 1) return null;
    return {
      x: (_proj.x * 0.5 + 0.5) * window.innerWidth,
      y: (-_proj.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  private screenOf(x: number, y: number, z: number): { x: number; y: number } | null {
    if (this.renderer.xr.isPresenting) return null;
    this.view.table.updateWorldMatrix(true, true);
    this.view.worldPoint(x, y, z, _proj);
    _proj.project(this.camera);
    if (_proj.z > 1) return null;
    return {
      x: (_proj.x * 0.5 + 0.5) * window.innerWidth,
      y: (-_proj.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  dismissCoach(): void {
    this.coach.dismiss();
    this.syncCoach();
  }

  private syncCoach(): void {
    const show = !this.training?.active && this.coach.active;
    const text = show ? this.coach.text : null;
    this.hud.setCoach(text);
    this.view.setCoach(text);
  }

  private feel(reason: HapticReason, hand?: 'left' | 'right' | 'either' | 'none'): void {
    if (!this.haptics.pulse(reason, hand)) return;
    if (reason !== 'detent') {
      this.hud.flashRim();
      this.xr.flash();
    }
  }

  private note(message: string): void {
    this.lastToast = message;
    this.hud.toast(message);
    this.notes.push(message);
    if (this.notes.length > 8) this.notes.shift();
  }

  /** Harness clock. Skips the wait in a proof without changing match rules. */
  advance(seconds: number): void {
    if (!this.harness.enabled) return;
    if (this.training?.active && this.training.phase === 'play') {
      this.training.advanceClock(seconds);
      return;
    }
    const steps = Math.max(0, Math.min(2400, Math.round(seconds / 0.05)));
    for (let i = 0; i < steps; i++) {
      this.sim.update(0.05);
      this.consumeEvents();
    }
  }
}

function tracerColor(skin: 'redline' | 'varn' | 'aegis', voice: string): string {
  if (skin === 'varn') return voice === 'melee' ? '#c6ff4a' : '#7dff9a';
  if (skin === 'aegis') return '#f0c56a';
  if (voice === 'rail') return '#9ef5ff';
  if (voice === 'siege') return '#ffb84d';
  return '#ff5a3c';
}

function rivalHornColor(rival: RivalId): string {
  return rival === 'aegis' ? '#f0c56a' : '#7dff9a';
}

function readHarness(): HarnessOptions {
  const params = new URLSearchParams(location.search);
  const enabled = params.has('harness');
  const raw = Number(params.get('trainingSeconds'));
  const scaleRaw = Number(params.get('trainingScale'));
  return {
    enabled,
    trainingSeconds: enabled && Number.isFinite(raw) ? Math.min(60, Math.max(3, raw)) : 60,
    clockOnVr: enabled && params.has('clockOnVr'),
    instantBuild: enabled && params.has('instantBuild'),
    timeScale: enabled && Number.isFinite(scaleRaw) && scaleRaw > 0 ? Math.min(6, scaleRaw) : 1,
  };
}

function readPause(): boolean {
  try {
    return localStorage.getItem('glassreach.pauseMatch') !== '0';
  } catch {
    return true;
  }
}

function publicOrder(order: Order | null): Record<string, unknown> | null {
  if (!order) return null;
  if (order.type === 'attack') return { type: 'attack', targetId: order.targetId };
  if (order.type === 'move') return { type: 'move', x: order.x, z: order.z, attackMove: order.attackMove };
  if (order.type === 'patrol') return { type: 'patrol', ax: order.ax, az: order.az, bx: order.bx, bz: order.bz, toB: order.toB };
  if (order.type === 'gather') return { type: 'gather', nodeId: order.nodeId };
  if (order.type === 'return') return { type: 'return', buildingId: order.buildingId };
  if (order.type === 'harvestFeature' || order.type === 'attackFeature') {
    return { type: order.type, featureId: order.featureId };
  }
  if (order.type === 'repair') return { type: 'repair', targetId: order.targetId };
  return { type: 'build', buildingId: order.buildingId };
}

function rayFrom(origin: [number, number, number], dir: [number, number, number]): THREE.Ray {
  _rayOrigin.set(origin[0], origin[1], origin[2]);
  _rayDir.set(dir[0], dir[1], dir[2]);
  return _worldRay.set(_rayOrigin, _rayDir);
}

function buttonsDown(snapshot: DeviceSnapshot): boolean {
  if (snapshot.mouse.left || snapshot.mouse.right || snapshot.mouse.middle) return true;
  return snapshot.xr.some((hand) => hand.trigger || hand.grip || hand.primary || hand.secondary || hand.pinch || hand.fist || hand.poke);
}
