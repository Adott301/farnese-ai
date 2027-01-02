'use client';

import React, { useEffect, useRef, useState } from 'react';
import { motion, useAnimationFrame, useMotionValue, useReducedMotion } from 'framer-motion';
import type { Season } from '@/lib/season';

export interface SeasonalParticlesProps {
  season: Season;
  isEnabled: boolean;
}

interface ParticleSeed {
  id: number;
  xRatio: number;
  startDelay: number;
  vx: number;
  vy: number;
  sizePx: number;
  activeOpacity: number;
  lifespanSec: number;
}

const SEASON_SPHERE_STYLES: Record<Season, { className: string; glow: string }> = {
  winter: {
    className: 'bg-sky-400/85 dark:bg-white/90 ring-1 ring-sky-500/20 dark:ring-white/20 shadow-sm',
    glow: '0 0 7px rgba(56, 189, 248, 0.75)',
  },
  spring: {
    className: 'bg-pink-400/80 dark:bg-pink-300/85 ring-1 ring-pink-500/20 shadow-sm',
    glow: '0 0 6px rgba(244, 114, 182, 0.75)',
  },
  summer: {
    className: 'bg-amber-400/85 dark:bg-yellow-300/85 ring-1 ring-amber-500/20 shadow-sm',
    glow: '0 0 7px rgba(251, 191, 36, 0.8)',
  },
  autumn: {
    className: 'bg-orange-500/85 dark:bg-orange-400/85 ring-1 ring-orange-600/20 shadow-sm',
    glow: '0 0 6px rgba(239, 68, 68, 0.65)',
  },
};

const PARTICLE_COUNT = 65;
const PILE_BINS = 48;
const GRAVITY = 85;
const RESTITUTION = 0.58;

interface PhysicsSphereProps {
  seed: ParticleSeed;
  season: Season;
  sphereStyle: { className: string; glow: string };
  containerRef: React.RefObject<HTMLDivElement | null>;
  pileBinsRef: React.RefObject<Float32Array>;
  resizeEpochRef: React.RefObject<number>;
}

const PhysicsSphere: React.FC<PhysicsSphereProps> = ({
  seed,
  season,
  sphereStyle,
  containerRef,
  pileBinsRef,
  resizeEpochRef,
}) => {
  const x = useMotionValue(0);
  const y = useMotionValue(-12);
  const opacity = useMotionValue(0);
  const scale = useMotionValue(1);

  const stateRef = useRef({
    initialized: false,
    waitingSec: seed.startDelay,
    px: 0,
    py: -10,
    vx: seed.vx,
    vy: seed.vy,
    isSettled: false,
    settledAge: 0,
    settledBin: -1,
    settledThickness: 0,
    seenResizeEpoch: 0,
    age: 0,
  });

  useEffect(() => {
    const st = stateRef.current;
    st.initialized = false;
    st.waitingSec = seed.startDelay;
    st.isSettled = false;
    st.settledAge = 0;
    st.settledBin = -1;
    st.settledThickness = 0;
    st.seenResizeEpoch = resizeEpochRef.current;
    st.vx = seed.vx;
    st.vy = seed.vy;
    opacity.set(0);
    scale.set(1);
  }, [season, seed.startDelay, seed.vx, seed.vy, opacity, scale, resizeEpochRef]);

  useAnimationFrame((_, deltaMs) => {
    const container = containerRef.current;
    if (!container) return;

    const w = container.clientWidth || 600;
    const h = container.clientHeight || 72;
    const dt = Math.min(deltaMs, 48) / 1000;
    const st = stateRef.current;
    const r = seed.sizePx / 2;

    if (st.seenResizeEpoch !== resizeEpochRef.current) {
      st.seenResizeEpoch = resizeEpochRef.current;
      if (st.isSettled) {
        st.isSettled = false;
        st.settledAge = 0;
        st.settledBin = -1;
        st.settledThickness = 0;
        st.vy = Math.random() * 50 + 20;
        st.vx = (Math.random() - 0.5) * 20;
        scale.set(1);
        opacity.set(seed.activeOpacity);
      }
      if (st.py > h - r) {
        st.py = Math.max(r, h - r);
      }
    }

    if (st.waitingSec > 0) {
      st.waitingSec -= dt;
      return;
    }

    if (!st.initialized) {
      st.px = Math.min(Math.max(seed.xRatio * w, r), w - r);
      st.py = -r;
      st.initialized = true;
    }

    st.age += dt;
    const bins = pileBinsRef.current;
    const maxPileHeight = Math.min(h * 0.22, 14);

    if (st.isSettled) {
      st.settledAge += dt;
      const fadeStart = seed.lifespanSec - 1.5;

      if (st.settledAge >= seed.lifespanSec) {
        // Release bin thickness and respawn at top
        if (st.settledBin >= 0 && st.settledBin < PILE_BINS) {
          bins[st.settledBin] = Math.max(0, bins[st.settledBin] - st.settledThickness);
        }
        st.isSettled = false;
        st.settledAge = 0;
        st.settledBin = -1;
        st.settledThickness = 0;
        st.px = r + Math.random() * Math.max(w - seed.sizePx, 20);
        st.py = -r;
        st.vx = (Math.random() - 0.5) * 26;
        st.vy = 14 + Math.random() * 18;
        scale.set(1);
        opacity.set(seed.activeOpacity);
      } else if (st.settledAge > fadeStart) {
        const remain = Math.max(0, (seed.lifespanSec - st.settledAge) / 1.5);
        scale.set(1.35);
        opacity.set(0.58 * remain);
      } else {
        scale.set(1.35);
        opacity.set(0.58);
      }

      x.set(st.px - r);
      y.set(st.py - r);
      return;
    }

    // Apply gravity and gentle seasonal horizontal drift
    st.vy += GRAVITY * dt;
    if (season === 'autumn' || season === 'spring') {
      st.vx += Math.sin(st.age * 3 + seed.id) * 14 * dt;
    }

    st.px += st.vx * dt;
    st.py += st.vy * dt;

    // Left / Right wall collision (x = 0 .. width)
    if (st.px <= r) {
      st.px = r;
      st.vx = Math.abs(st.vx) * 0.8;
    } else if (st.px >= w - r) {
      st.px = w - r;
      st.vx = -Math.abs(st.vx) * 0.8;
    }

    // Top ceiling clamp if bounced high
    if (st.py < -r * 2) {
      st.py = -r * 2;
      st.vy = Math.abs(st.vy) * 0.5;
    }

    // Floor & pile collision
    const binIdx = Math.min(
      PILE_BINS - 1,
      Math.max(0, Math.floor((st.px / Math.max(w, 1)) * PILE_BINS))
    );
    const currentPile = Math.min(bins[binIdx], maxPileHeight);
    const floorY = h - r - currentPile;

    if (st.py >= floorY) {
      st.py = floorY;
      const bounceVy = -st.vy * RESTITUTION;
      st.vx *= 0.82;

      if (Math.abs(bounceVy) < 22) {
        // Settle into accumulation layer
        st.isSettled = true;
        st.settledAge = 0;
        st.settledBin = binIdx;
        const addThickness = Math.min(r * 0.9, Math.max(0, maxPileHeight - bins[binIdx]));
        st.settledThickness = addThickness;
        bins[binIdx] += addThickness;
        st.vx = 0;
        st.vy = 0;
        scale.set(1.35);
        opacity.set(0.58);
      } else {
        st.vy = bounceVy;
        scale.set(1);
        opacity.set(seed.activeOpacity);
      }
    } else {
      scale.set(1);
      opacity.set(seed.activeOpacity);
    }

    x.set(st.px - r);
    y.set(st.py - r);
  });

  return (
    <motion.div
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: `${seed.sizePx}px`,
        height: `${seed.sizePx}px`,
        x,
        y,
        scale,
        opacity,
        boxShadow: sphereStyle.glow,
        filter: 'blur(0.4px)',
      }}
      className={`rounded-full pointer-events-none select-none ${sphereStyle.className}`}
    />
  );
};

export const SeasonalParticles: React.FC<SeasonalParticlesProps> = ({
  season,
  isEnabled,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pileBinsRef = useRef<Float32Array>(new Float32Array(PILE_BINS));
  const resizeEpochRef = useRef<number>(0);
  const lastHeightRef = useRef<number>(0);
  const [seeds, setSeeds] = useState<ParticleSeed[]>([]);

  useEffect(() => {
    pileBinsRef.current.fill(0);
  }, [season, isEnabled]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    lastHeightRef.current = el.clientHeight;

    const handleContainerResize = (nextHeight: number) => {
      if (Math.abs(nextHeight - lastHeightRef.current) < 2) return;
      lastHeightRef.current = nextHeight;
      pileBinsRef.current.fill(0);
      resizeEpochRef.current += 1;
    };

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nextHeight = entry.contentRect.height || el.clientHeight;
        handleContainerResize(nextHeight);
      }
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, [isEnabled, shouldReduceMotion, seeds.length]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const generated: ParticleSeed[] = Array.from({ length: PARTICLE_COUNT }, (_, idx) => ({
        id: idx,
        xRatio: 0.02 + Math.random() * 0.96,
        startDelay: (idx / PARTICLE_COUNT) * 4.5 + Math.random() * 0.6,
        vx: (Math.random() - 0.5) * 24,
        vy: 12 + Math.random() * 18,
        sizePx: 3 + Math.random() * 3,
        activeOpacity: 0.65 + Math.random() * 0.25,
        lifespanSec: 5 + Math.random() * 3.5,
      }));
      setSeeds(generated);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  if (!isEnabled || shouldReduceMotion || seeds.length === 0) {
    return null;
  }

  const sphereStyle = SEASON_SPHERE_STYLES[season];

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none z-0 overflow-hidden"
    >
      {seeds.map((seed) => (
        <PhysicsSphere
          key={seed.id}
          seed={seed}
          season={season}
          sphereStyle={sphereStyle}
          containerRef={containerRef}
          pileBinsRef={pileBinsRef}
          resizeEpochRef={resizeEpochRef}
        />
      ))}
    </div>
  );
};

export default SeasonalParticles;
