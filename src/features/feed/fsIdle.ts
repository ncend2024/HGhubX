import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type DOMAttributes, type RefObject } from "react";

type IdlePhase = "visible" | "faded" | "hidden";
const FADE_HOLD_MS = 3000;

export type HomeNavIdle = { phase: IdlePhase; fadeOpacity: number; onActivity: () => void };
export const HomeNavIdleContext = createContext<((value: HomeNavIdle | null) => void) | null>(null);
export const DuoSeatedDeckContext = createContext<((mounted: boolean) => void) | null>(null);

export function useHomeNavIdle(active: boolean, phase: IdlePhase, fadeOpacity: number, onActivity: () => void) {
  const publish = useContext(HomeNavIdleContext);
  useLayoutEffect(() => {
    if (active) publish?.({ phase, fadeOpacity, onActivity });
  }, [active, phase, fadeOpacity, onActivity, publish]);
  useLayoutEffect(() => {
    if (active && publish) return () => publish(null);
  }, [active, publish]);
}

/**
 * One two-stage timer for ordinary and fullscreen Feed playback.
 *
 * Playback controls are manual-reveal only: they start hidden and stay hidden
 * through autoplay, automatic episode/source switches and resume, until the
 * user taps the surface (or uses the mouse/keyboard on desktop). `arm()` only
 * (re)schedules the fade-out from the current phase and never reveals;
 * `wake()` is the explicit manual reveal. Pause/error states force the
 * controls visible via `forceVisible`; when that lifts (resume, error
 * cleared) the controls show once and then fade on the usual timer. Open
 * panels/menus do not force visibility: Feed force-closes them the moment
 * the controls fade out, and overlay interaction re-arms this timer.
 *
 * The home bottom navigation keeps its original behaviour (visible on entry,
 * then fade/hide) on a separate phase sharing the same timer, so making the
 * controls manual-only does not hide the tab bar from the start.
 */
export function useFsIdle(
  isDesktop: boolean,
  fs: boolean,
  delaySecs: number,
  transparency: number,
  rootRef: RefObject<HTMLDivElement | null>,
  suspended: boolean,
  forceVisible = false,
) {
  const [idle, setIdle] = useState(false); // User-requested clean screen, independent of automatic idle.
  // 老爷: 控制栏改回原来的样子——进入先显示，几秒后淡出；想干净就用锁屏。
  const [timedPhase, setTimedPhase] = useState<IdlePhase>("visible");
  const [navTimedPhase, setNavTimedPhase] = useState<IdlePhase>("visible");
  const enabled = delaySecs > 0 && !suspended;
  const phase: IdlePhase = delaySecs <= 0 || forceVisible ? "visible" : timedPhase;
  const navPhase: IdlePhase = delaySecs <= 0 || forceVisible ? "visible" : navTimedPhase;
  const options = useRef({ enabled, delaySecs });
  options.current = { enabled, delaySecs };
  const phaseRef = useRef<IdlePhase>(phase);
  phaseRef.current = phase;
  const navPhaseRef = useRef<IdlePhase>(navPhase);
  navPhaseRef.current = navPhase;
  const lastPointerArmRef = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const consumeSurfaceClick = useRef(false);

  const stop = useCallback(() => window.clearTimeout(timer.current), []);
  const schedule = useCallback(() => {
    stop();
    const canFade = () => {
      if (!options.current.enabled || document.hidden) return false;
      const focus = document.activeElement;
      if (!isDesktop || !focus || !rootRef.current?.contains(focus)) return true;
      try { return !focus.matches(":focus-visible"); }
      catch { return !focus.closest(".desktop-controls"); }
    };
    if (!canFade()) return;
    timer.current = window.setTimeout(() => {
      if (!canFade()) return;
      setTimedPhase((prev) => (prev === "hidden" ? prev : "faded"));
      setNavTimedPhase((prev) => (prev === "hidden" ? prev : "faded"));
      timer.current = window.setTimeout(() => {
        if (!canFade()) {
          setTimedPhase((prev) => (prev === "hidden" ? prev : "visible"));
          setNavTimedPhase((prev) => (prev === "hidden" ? prev : "visible"));
          return;
        }
        setTimedPhase("hidden");
        setNavTimedPhase("hidden");
      }, FADE_HOLD_MS);
    }, options.current.delaySecs * 1000);
  }, [isDesktop, rootRef, stop]);
  // Reschedule fade-out without revealing: automatic transitions (autoplay,
  // episode/source switch, returning to foreground) must not show controls.
  const arm = useCallback(() => {
    lastPointerArmRef.current = performance.now();
    if (phaseRef.current === "hidden" && navPhaseRef.current === "hidden") {
      stop();
      return;
    }
    schedule();
  }, [schedule, stop]);
  // Explicit manual reveal (tap, mouse move, keyboard focus, unlock, ...).
  const wake = useCallback(() => {
    setIdle(false);
    setTimedPhase("visible");
    setNavTimedPhase("visible");
    schedule();
  }, [schedule]);
  // Bottom-navigation activity reveals only the navigation, not the controls.
  const wakeNav = useCallback(() => {
    setNavTimedPhase("visible");
    schedule();
  }, [schedule]);
  const onPointerMove = useCallback(() => {
    if (!isDesktop) return;
    const now = performance.now();
    if (phaseRef.current === "visible" && now - lastPointerArmRef.current < 200) return;
    lastPointerArmRef.current = now;
    wake();
  }, [isDesktop, wake]);

  useEffect(() => {
    arm();
    document.addEventListener("visibilitychange", arm);
    return () => { stop(); document.removeEventListener("visibilitychange", arm); };
  }, [arm, stop, delaySecs, enabled, fs]);

  // Leaving a forced-visible state (resume from pause, closing a panel,
  // clearing an error) shows the controls once, then they fade as usual
  // instead of vanishing in the same frame playback resumes.
  const wasForceVisible = useRef(forceVisible);
  useEffect(() => {
    const was = wasForceVisible.current;
    wasForceVisible.current = forceVisible;
    if (was && !forceVisible && delaySecs > 0) wake();
  }, [forceVisible, delaySecs, wake]);

  // Overlay interaction (scrolling a panel, dragging a slider, typing in
  // search/comments) keeps the controls — and therefore the overlay, which
  // force-closes on fade-out — alive. `arm` preserves the current phase, so
  // touching the video surface never reveals hidden controls by itself.
  const lastActivityArmRef = useRef(0);
  const activityArm = useCallback(() => {
    const now = performance.now();
    if (now - lastActivityArmRef.current < 250) return;
    lastActivityArmRef.current = now;
    arm();
  }, [arm]);

  const activity: DOMAttributes<HTMLDivElement> = {
    onFocusCapture(event) {
      let keyboard = false;
      try { keyboard = event.target instanceof Element && event.target.matches(":focus-visible"); } catch { /* ignore */ }
      if (keyboard) wake();
      else arm();
    },
    onBlurCapture: arm,
    onPointerMove: isDesktop ? onPointerMove : undefined,
    onWheelCapture: wake,
    onTouchMoveCapture: activityArm,
    onScrollCapture: activityArm,
    onInputCapture: activityArm,
    onKeyDownCapture: wake,
    onPointerDownCapture(event) {
      const surface = event.target instanceof Element && !!event.target.closest("[data-playback-surface]");
      if (!isDesktop && surface) return; // The gesture handler must first see the idle state.
      consumeSurfaceClick.current = isDesktop && phase === "hidden" && surface;
      wake();
    },
    onClickCapture(event) {
      if (!consumeSurfaceClick.current) return;
      consumeSurfaceClick.current = false;
      if (event.detail === 0) return;
      event.preventDefault();
      event.stopPropagation();
    },
  };
  const fadeOpacity = (100 - transparency) / 100;
  const stageProps = {
    ...activity,
    "data-idle-controls": phase,
    style: { "--idle-controls-opacity": fadeOpacity } as CSSProperties,
  };
  return { idle, setIdle, wake, wakeNav, arm, phase, navPhase, fadeOpacity, stageProps };
}
