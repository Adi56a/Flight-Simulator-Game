import { useCallback, useEffect, useRef, useState } from 'react';
import { AIRCRAFT_LIST, AircraftId, PAINT_SKINS, TRAIL_STYLES, getAircraftSpec } from './config/aircraft';
import { GameModeId, getModeMeta } from './config/modes';
import { DAILY_STREAK_REWARDS, SEASON_PASS_TIERS, ShopBundle } from './config/progression';
import { TimeOfDayId } from './config/world';
import {
  EngineSceneState,
  GameEngine,
  HudSnapshot,
  PhotoFilterId,
} from './core/GameEngine';
import { MobileInputState } from './core/InputManager';
import { RunResult } from './modes/ModeController';
import { GhostFrame } from './physics/flightModel';
import { monetizationService } from './services/monetizationService';
import { NovaMessage, novaService } from './services/novaService';
import {
  GameSettings,
  SaveData,
  loadSave,
  persistSave,
} from './services/saveService';
import { LoadingScreen } from './ui/LoadingScreen';
import { MainMenu } from './ui/MainMenu';
import { FlightHUD } from './ui/FlightHUD';
import { HangarScreen } from './ui/HangarScreen';
import { ShopPassModal } from './ui/ShopPassModal';
import { SettingsModal } from './ui/SettingsModal';
import { PhotoModeOverlay } from './ui/PhotoModeOverlay';
import {
  CrashOverlay,
  PauseModal,
  ReplayOverlay,
  ResultsModal,
} from './ui/PauseAndResultsModals';

const PHOTO_CSS_FILTERS: Record<PhotoFilterId, string> = {
  none: 'none',
  cinematic: 'contrast(1.12) saturate(1.08)',
  golden: 'sepia(0.28) saturate(1.22) brightness(1.04)',
  noir: 'grayscale(1) contrast(1.3)',
  vivid: 'saturate(1.42) contrast(1.06)',
  vintage: 'sepia(0.45) contrast(0.95) brightness(1.03)',
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [save, setSave] = useState<SaveData>(() => loadSave());
  const saveRef = useRef<SaveData>(save);
  saveRef.current = save;

  const [loading, setLoading] = useState(true);
  const [sceneState, setSceneState] = useState<EngineSceneState>('menu');
  const [selectedMode, setSelectedMode] = useState<GameModeId>('ring-rush');
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [novaMessage, setNovaMessage] = useState<NovaMessage | null>(null);
  const [muted, setMuted] = useState(false);

  const [showShop, setShowShop] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [photoFilter, setPhotoFilter] = useState<PhotoFilterId>('none');
  const [crashReason, setCrashReason] = useState('Terrain impact');
  const [lastResult, setLastResult] = useState<RunResult | null>(null);
  const [doubledReward, setDoubledReward] = useState(false);
  const [adProgress, setAdProgress] = useState<number | null>(null);

  const updateSave = useCallback((updater: (prev: SaveData) => SaveData) => {
    setSave((prev) => {
      const next = updater(prev);
      persistSave(next);
      return next;
    });
  }, []);

  // Sync document.body.dataset.state for reliable state machine inspection
  useEffect(() => {
    const mapped =
      loading
        ? 'loading'
        : sceneState === 'menu'
        ? 'title'
        : sceneState === 'results' || sceneState === 'crash'
        ? 'gameover'
        : sceneState;
    document.body.dataset.state = mapped;
  }, [loading, sceneState]);

  const handleLaunch = useCallback((modeId: GameModeId) => {
    setSelectedMode(modeId);
    setShowShop(false);
    setShowSettings(false);
    setDoubledReward(false);
    setLastResult(null);
    setPhotoFilter('none');
    engineRef.current?.setPhotoFilter('none');
    engineRef.current?.startFlight(modeId, saveRef.current.ghostBestRun);
  }, []);

  // Initialize Three.js GameEngine ONCE inside isolated mountRef
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initialSave = saveRef.current;
    const engine = new GameEngine(
      container,
      initialSave.selectedAircraft,
      initialSave.selectedSkin,
      initialSave.selectedTrail,
      initialSave.settings,
      {
        onHudUpdate: (snap) => setHud(snap),
        onStateChange: (st) => setSceneState(st),
        onCrash: (reason) => setCrashReason(reason),
        onRunFinished: (result, ghostFrames) => {
          setLastResult(result);
          updateSave((prev) => {
            const bestPrev = prev.bestScores[result.modeId] ?? 0;
            const nextBest = {
              ...prev.bestScores,
              [result.modeId]: Math.max(bestPrev, result.score),
            };

            // Update Daily Challenge local leaderboard
            let dailyLeaderboard = prev.dailyLeaderboard;
            if (result.modeId === 'daily-challenge' && result.score > 0) {
              const filtered = dailyLeaderboard.filter((e) => !e.isPlayer);
              const existingPlayer = dailyLeaderboard.find((e) => e.isPlayer);
              const bestPlayerScore = Math.max(existingPlayer?.score ?? 0, result.score);
              dailyLeaderboard = [
                ...filtered,
                {
                  pilot: prev.pilotName,
                  score: bestPlayerScore,
                  timeSec: result.timeSec,
                  aircraft: prev.selectedAircraft,
                  isPlayer: true,
                },
              ]
                .sort((a, b) => b.score - a.score)
                .slice(0, 6);
            }

            // Persist best Ghost Race recording
            let ghostBestScore = prev.ghostBestScore;
            let ghostBestRun: GhostFrame[] = prev.ghostBestRun;
            if (
              (result.modeId === 'ghost-race' || result.modeId === 'ring-rush') &&
              result.completed &&
              result.score > prev.ghostBestScore &&
              ghostFrames.length > 10
            ) {
              ghostBestScore = result.score;
              ghostBestRun = ghostFrames;
            }

            return {
              ...prev,
              xp: prev.xp + result.xpEarned,
              skybits: prev.skybits + result.skybitsEarned,
              bestScores: nextBest,
              dailyLeaderboard,
              ghostBestScore,
              ghostBestRun,
            };
          });
        },
        onNovaEvent: (event, telemetry, detail) => {
          const cur = saveRef.current;
          const ac = getAircraftSpec(cur.selectedAircraft);
          novaService
            .requestCallout(
              {
                event,
                mode: getModeMeta(engine.mode.modeId).name,
                aircraft: ac.name,
                speedKts: telemetry.speedKts,
                altitudeM: telemetry.altitudeM,
                detail,
              },
              cur.settings.voiceTts
            )
            .then((msg) => {
              if (msg) setNovaMessage(msg);
            });
        },
        onReady: () => {
          window.setTimeout(() => {
            setLoading(false);
            const params = new URLSearchParams(window.location.search);
            if (params.get('autostart') === '1') {
              handleLaunch('ring-rush');
            }
          }, 420);
        },
      }
    );

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [handleLaunch, updateSave]);

  // Title-screen keyboard Start handshake (Enter / Space)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (loading || showShop || showSettings) return;
      if (sceneState === 'menu' && (e.code === 'Enter' || e.code === 'Space')) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT') return;
        e.preventDefault();
        handleLaunch(selectedMode);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [loading, showShop, showSettings, sceneState, selectedMode, handleLaunch]);

  const uiClick = useCallback(() => {
    engineRef.current?.audio.playUiClick();
  }, []);

  const handleUpdateSettings = useCallback(
    (patch: Partial<GameSettings>) => {
      updateSave((prev) => {
        const nextSettings: GameSettings = { ...prev.settings, ...patch };
        engineRef.current?.applySettings(nextSettings);
        return { ...prev, settings: nextSettings };
      });
    },
    [updateSave]
  );

  const handleChangeTimeOfDay = useCallback(
    (tod: TimeOfDayId) => {
      engineRef.current?.setTimeOfDay(tod);
      updateSave((prev) => ({
        ...prev,
        settings: { ...prev.settings, timeOfDay: tod },
      }));
    },
    [updateSave]
  );

  const handleSelectAircraft = useCallback(
    (id: AircraftId) => {
      updateSave((prev) => {
        engineRef.current?.setAircraft(id, prev.selectedSkin, prev.selectedTrail);
        return { ...prev, selectedAircraft: id };
      });
    },
    [updateSave]
  );

  const handleUnlockAircraft = useCallback(
    (id: AircraftId) => {
      const spec = AIRCRAFT_LIST.find((a) => a.id === id);
      if (!spec) return;
      updateSave((prev) => {
        if (prev.unlockedAircraft.includes(id) || prev.skybits < spec.skybitsCost) return prev;
        engineRef.current?.setAircraft(id, prev.selectedSkin, prev.selectedTrail);
        return {
          ...prev,
          skybits: prev.skybits - spec.skybitsCost,
          unlockedAircraft: [...prev.unlockedAircraft, id],
          selectedAircraft: id,
        };
      });
    },
    [updateSave]
  );

  const handleSelectSkin = useCallback(
    (skinId: string) => {
      updateSave((prev) => {
        engineRef.current?.setAircraft(prev.selectedAircraft, skinId, prev.selectedTrail);
        return { ...prev, selectedSkin: skinId };
      });
    },
    [updateSave]
  );

  const handleUnlockSkin = useCallback(
    (skinId: string) => {
      const skin = PAINT_SKINS.find((s) => s.id === skinId);
      if (!skin) return;
      updateSave((prev) => {
        if (prev.unlockedSkins.includes(skinId) || prev.skybits < skin.cost) return prev;
        engineRef.current?.setAircraft(prev.selectedAircraft, skinId, prev.selectedTrail);
        return {
          ...prev,
          skybits: prev.skybits - skin.cost,
          unlockedSkins: [...prev.unlockedSkins, skinId],
          selectedSkin: skinId,
        };
      });
    },
    [updateSave]
  );

  const handleSelectTrail = useCallback(
    (trailId: string) => {
      updateSave((prev) => {
        engineRef.current?.setAircraft(prev.selectedAircraft, prev.selectedSkin, trailId);
        return { ...prev, selectedTrail: trailId };
      });
    },
    [updateSave]
  );

  const handleUnlockTrail = useCallback(
    (trailId: string) => {
      const trail = TRAIL_STYLES.find((t) => t.id === trailId);
      if (!trail) return;
      updateSave((prev) => {
        if (prev.unlockedTrails.includes(trailId) || prev.skybits < trail.cost) return prev;
        engineRef.current?.setAircraft(prev.selectedAircraft, prev.selectedSkin, trailId);
        return {
          ...prev,
          skybits: prev.skybits - trail.cost,
          unlockedTrails: [...prev.unlockedTrails, trailId],
          selectedTrail: trailId,
        };
      });
    },
    [updateSave]
  );

  const handlePurchaseBundle = useCallback(
    async (bundle: ShopBundle) => {
      if (bundle.skybitsCost && saveRef.current.skybits < bundle.skybitsCost) return;
      const res = await monetizationService.purchase(bundle.id);
      if (!res.success) return;
      updateSave((prev) => {
        const nextSkins = Array.from(new Set([...prev.unlockedSkins, ...(bundle.rewards.skins ?? [])]));
        const nextTrails = Array.from(new Set([...prev.unlockedTrails, ...(bundle.rewards.trails ?? [])]));
        const selectedSkin = bundle.rewards.skins?.[0] ?? prev.selectedSkin;
        const selectedTrail = bundle.rewards.trails?.[0] ?? prev.selectedTrail;
        engineRef.current?.setAircraft(prev.selectedAircraft, selectedSkin, selectedTrail);
        return {
          ...prev,
          skybits: prev.skybits - (bundle.skybitsCost ?? 0) + (bundle.rewards.skybits ?? 0),
          unlockedSkins: nextSkins,
          unlockedTrails: nextTrails,
          selectedSkin,
          selectedTrail,
          premiumPassOwned: prev.premiumPassOwned || Boolean(bundle.rewards.premiumPass),
        };
      });
    },
    [updateSave]
  );

  const handleClaimSeasonTier = useCallback(
    (tierNum: number, track: 'free' | 'premium') => {
      const tier = SEASON_PASS_TIERS.find((t) => t.tier === tierNum);
      if (!tier) return;
      const reward = track === 'free' ? tier.freeReward : tier.premiumReward;
      updateSave((prev) => {
        const claimedArr = track === 'free' ? prev.claimedFreeTiers : prev.claimedPremiumTiers;
        if (claimedArr.includes(tierNum)) return prev;
        let skybits = prev.skybits;
        let unlockedSkins = prev.unlockedSkins;
        let unlockedTrails = prev.unlockedTrails;
        if (reward.type === 'skybits') skybits += Number(reward.value);
        if (reward.type === 'skin') unlockedSkins = Array.from(new Set([...unlockedSkins, String(reward.value)]));
        if (reward.type === 'trail') unlockedTrails = Array.from(new Set([...unlockedTrails, String(reward.value)]));
        return {
          ...prev,
          skybits,
          unlockedSkins,
          unlockedTrails,
          claimedFreeTiers: track === 'free' ? [...prev.claimedFreeTiers, tierNum] : prev.claimedFreeTiers,
          claimedPremiumTiers: track === 'premium' ? [...prev.claimedPremiumTiers, tierNum] : prev.claimedPremiumTiers,
        };
      });
    },
    [updateSave]
  );

  const handleClaimDailyStreak = useCallback(() => {
    updateSave((prev) => {
      if (prev.claimedTodayStreak) return prev;
      const reward = DAILY_STREAK_REWARDS[(prev.streakCount - 1) % DAILY_STREAK_REWARDS.length];
      return {
        ...prev,
        skybits: prev.skybits + reward.skybits,
        xp: prev.xp + reward.xp,
        claimedTodayStreak: true,
      };
    });
  }, [updateSave]);

  const handleWatchAdContinue = useCallback(async () => {
    setAdProgress(5);
    const res = await monetizationService.showRewardedAd('crash_continue', (p) => setAdProgress(p));
    setAdProgress(null);
    if (res.completed) {
      engineRef.current?.continueAfterCrash();
    }
  }, []);

  const handleDoubleRewardAd = useCallback(async () => {
    if (!lastResult || doubledReward) return;
    setAdProgress(5);
    const res = await monetizationService.showRewardedAd('double_reward', (p) => setAdProgress(p));
    setAdProgress(null);
    if (res.completed) {
      setDoubledReward(true);
      updateSave((prev) => ({
        ...prev,
        xp: prev.xp + lastResult.xpEarned,
        skybits: prev.skybits + lastResult.skybitsEarned,
      }));
    }
  }, [lastResult, doubledReward, updateSave]);

  const handleReturnToTitle = useCallback(async () => {
    await monetizationService.showInterstitial();
    setPhotoFilter('none');
    engineRef.current?.setPhotoFilter('none');
    engineRef.current?.setSceneState('menu');
  }, []);

  const handleMobileInputChange = useCallback((patch: Partial<MobileInputState>) => {
    const engine = engineRef.current;
    if (!engine) return;
    Object.assign(engine.input.mobile, patch);
  }, []);

  const handleDownloadScreenshot = useCallback(() => {
    const dataUrl = engineRef.current?.captureScreenshot();
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `skydrift-photo-${Date.now()}.png`;
    a.click();
  }, []);

  const cbClass =
    save.settings.colorblindMode !== 'none' ? `cb-${save.settings.colorblindMode}` : '';
  const motionClass = save.settings.reducedMotion ? 'reduced-motion' : '';

  return (
    <div className={`relative w-full h-full overflow-hidden bg-[#060b14] ${cbClass} ${motionClass}`}>
      {/* SVG Colorblind Accessibility Filters */}
      <svg className="hidden" aria-hidden="true">
        <defs>
          <filter id="cb-protanopia">
            <feColorMatrix type="matrix" values="0.567 0.433 0 0 0 0.558 0.442 0 0 0 0 0.242 0.758 0 0 0 0 0 1 0" />
          </filter>
          <filter id="cb-deuteranopia">
            <feColorMatrix type="matrix" values="0.625 0.375 0 0 0 0.7 0.3 0 0 0 0 0.3 0.7 0 0 0 0 0 1 0" />
          </filter>
          <filter id="cb-tritanopia">
            <feColorMatrix type="matrix" values="0.95 0.05 0 0 0 0 0.433 0.567 0 0 0 0.475 0.525 0 0 0 0 0 1 0" />
          </filter>
        </defs>
      </svg>

      {/* Isolated Full-Bleed WebGL Mount Container */}
      <div
        ref={mountRef}
        className="fixed inset-0 w-full h-full"
        style={{
          filter:
            sceneState === 'photo' && engineRef.current?.isSoftwareGl
              ? PHOTO_CSS_FILTERS[photoFilter]
              : undefined,
        }}
      />

      <LoadingScreen visible={loading} />

      {/* Main Title Overlay */}
      {!loading && sceneState === 'menu' && (
        <MainMenu
          save={save}
          selectedMode={selectedMode}
          onSelectMode={setSelectedMode}
          onLaunch={handleLaunch}
          onOpenHangar={() => engineRef.current?.setSceneState('hangar')}
          onOpenShop={() => setShowShop(true)}
          onOpenSettings={() => setShowSettings(true)}
          onChangeTimeOfDay={handleChangeTimeOfDay}
          onUiClick={uiClick}
        />
      )}

      {/* Active Flight HUD */}
      {!loading && sceneState === 'playing' && (
        <FlightHUD
          hud={hud}
          hudScale={save.settings.hudScale}
          showFps={save.settings.showFps}
          muted={muted}
          isMobile={engineRef.current?.isMobile ?? false}
          novaMessage={novaMessage}
          voiceTts={save.settings.voiceTts}
          onToggleVoiceTts={() => handleUpdateSettings({ voiceTts: !save.settings.voiceTts })}
          onToggleMute={() => {
            const next = !muted;
            setMuted(next);
            engineRef.current?.audio.setMuted(next);
          }}
          onCycleCamera={() => engineRef.current?.cycleCamera()}
          onRewind={() => engineRef.current?.triggerRewind()}
          onPhotoMode={() => engineRef.current?.setSceneState('photo')}
          onPause={() => engineRef.current?.setSceneState('paused')}
          onDropCrate={() => engineRef.current?.triggerSupplyDrop()}
          onEndFreeFlight={() => engineRef.current?.endRunNow()}
          onMobileInputChange={handleMobileInputChange}
        />
      )}

      {/* Hangar Showcase Screen */}
      {!loading && sceneState === 'hangar' && (
        <HangarScreen
          save={save}
          onSelectAircraft={handleSelectAircraft}
          onUnlockAircraft={handleUnlockAircraft}
          onSelectSkin={handleSelectSkin}
          onUnlockSkin={handleUnlockSkin}
          onSelectTrail={handleSelectTrail}
          onUnlockTrail={handleUnlockTrail}
          onBack={() => engineRef.current?.setSceneState('menu')}
          onLaunch={() => handleLaunch(selectedMode)}
          onUiClick={uiClick}
        />
      )}

      {/* Photo Mode Overlay */}
      {!loading && sceneState === 'photo' && (
        <PhotoModeOverlay
          activeFilter={photoFilter}
          onSelectFilter={(f) => {
            setPhotoFilter(f);
            engineRef.current?.setPhotoFilter(f);
          }}
          onDownloadScreenshot={handleDownloadScreenshot}
          onExit={() => {
            setPhotoFilter('none');
            engineRef.current?.setPhotoFilter('none');
            engineRef.current?.setSceneState('playing');
          }}
          onUiClick={uiClick}
        />
      )}

      {/* Pause Modal */}
      {!loading && sceneState === 'paused' && !showSettings && (
        <PauseModal
          onResume={() => engineRef.current?.setSceneState('playing')}
          onRestart={() => handleLaunch(selectedMode)}
          onSettings={() => setShowSettings(true)}
          onMainMenu={handleReturnToTitle}
          onUiClick={uiClick}
        />
      )}

      {/* Crash Slow-Mo Recovery Bar */}
      {!loading && sceneState === 'crash' && (
        <CrashOverlay
          reason={crashReason}
          canRewind={hud?.canRewind ?? true}
          adProgress={adProgress}
          onRewind={() => engineRef.current?.triggerRewind()}
          onWatchAdContinue={handleWatchAdContinue}
          onFinishRun={() => engineRef.current?.endRunNow()}
          onUiClick={uiClick}
        />
      )}

      {/* Results Screen */}
      {!loading && sceneState === 'results' && lastResult && (
        <ResultsModal
          result={lastResult}
          totalXp={save.xp}
          doubledReward={doubledReward}
          adProgress={adProgress}
          hasReplay={(engineRef.current?.flight.ghostFrames.length ?? 0) > 6}
          onDoubleRewardAd={handleDoubleRewardAd}
          onWatchReplay={() => engineRef.current?.startReplay()}
          onRetry={() => handleLaunch(selectedMode)}
          onMainMenu={handleReturnToTitle}
          onUiClick={uiClick}
        />
      )}

      {/* Replay Playback Overlay */}
      {!loading && sceneState === 'replay' && (
        <ReplayOverlay
          progress={hud?.replayProgress ?? 0}
          onExit={() => engineRef.current?.setSceneState('results')}
        />
      )}

      {/* Cosmetic Shop, Season Pass & Daily Streak Modal */}
      {showShop && (
        <ShopPassModal
          save={save}
          onClose={() => setShowShop(false)}
          onPurchaseBundle={handlePurchaseBundle}
          onBuySkin={handleUnlockSkin}
          onBuyTrail={handleUnlockTrail}
          onClaimSeasonTier={handleClaimSeasonTier}
          onClaimDailyStreak={handleClaimDailyStreak}
          onLaunchDaily={() => handleLaunch('daily-challenge')}
          onUiClick={uiClick}
        />
      )}

      {/* Settings Modal */}
      {showSettings && (
        <SettingsModal
          save={save}
          onUpdateSettings={handleUpdateSettings}
          onImportSave={(imported) => {
            setSave(imported);
            engineRef.current?.setAircraft(imported.selectedAircraft, imported.selectedSkin, imported.selectedTrail);
            engineRef.current?.applySettings(imported.settings);
          }}
          onClose={() => setShowSettings(false)}
          onUiClick={uiClick}
        />
      )}
    </div>
  );
}
