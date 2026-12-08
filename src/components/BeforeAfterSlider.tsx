"use client";

import React, { useCallback, useRef, useState } from "react";

interface BeforeAfterSliderProps {
  beforeSrc: string;
  afterSrc: string;
  beforeLabel?: string;
  afterLabel?: string;
  altBefore: string;
  altAfter: string;
}

export function BeforeAfterSlider({
  beforeSrc,
  afterSrc,
  beforeLabel = "Original",
  afterLabel = "Virtual Try-On",
  altBefore,
  altAfter,
}: BeforeAfterSliderProps) {
  const [position, setPosition] = useState(55);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);

  const updateFromClientX = useCallback((clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPosition(Math.max(4, Math.min(96, Math.round(pct))));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    isDraggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    isDraggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div className="space-y-2.5">
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative aspect-[3/4] w-full overflow-hidden rounded-xl border border-[#DFD7CA] bg-[#EFEAE1] select-none touch-none cursor-ew-resize shadow-sm"
      >
        {/* Base Layer: After (Try-On Result) */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={afterSrc}
          alt={altAfter}
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover"
        />

        {/* Clipped Layer: Before (Original Model/Photo) */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={beforeSrc}
            alt={altBefore}
            draggable={false}
            className="h-full w-full object-cover"
          />
        </div>

        {/* Vertical Divider Line + Handle */}
        <div
          className="pointer-events-none absolute top-0 bottom-0 z-20 w-[2px] bg-white shadow-[0_0_10px_rgba(0,0,0,0.35)]"
          style={{ left: `${position}%` }}
        >
          <div className="absolute top-1/2 -left-4.5 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[#DFD7CA] bg-[#1A1816] text-white shadow-lg">
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M5.5 4L2 8L5.5 12M10.5 4L14 8L10.5 12"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>

        {/* Corner Labels */}
        <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-full bg-[#1A1816]/75 px-2.5 py-1 text-[11px] font-medium tracking-wide text-[#F8F5F0] backdrop-blur-sm">
          {beforeLabel}
        </div>
        <div className="pointer-events-none absolute top-3 right-3 z-10 flex items-center gap-1.5 rounded-full bg-[#B85C38]/92 px-2.5 py-1 text-[11px] font-medium tracking-wide text-white backdrop-blur-sm">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-white" />
          {afterLabel}
        </div>

        {/* Mandatory AI-Generated Disclosure Badge */}
        <div className="pointer-events-none absolute bottom-3 left-3 z-20 flex items-center gap-1.5 rounded-md border border-white/25 bg-[#1A1816]/82 px-2.5 py-1 text-[11px] font-medium text-[#F8F5F0] backdrop-blur-sm">
          <svg
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M8 1.5L9.7 6.3L14.5 8L9.7 9.7L8 14.5L6.3 9.7L1.5 8L6.3 6.3L8 1.5Z"
              stroke="#E9C79E"
              strokeWidth="1.3"
              fill="#E9C79E"
              fillOpacity="0.3"
            />
          </svg>
          AI-Generated Virtual Try-On
        </div>
      </div>

      {/* Accessible Slider Control */}
      <div className="flex items-center gap-3 px-1">
        <span className="text-[11px] font-medium uppercase tracking-wider text-[#5E5850]">
          Before
        </span>
        <input
          type="range"
          min={4}
          max={96}
          value={position}
          onChange={(e) => setPosition(Number(e.target.value))}
          aria-label="Compare before and after try-on"
          className="compare-range h-1.5 flex-1 cursor-pointer rounded-full bg-[#DFD7CA] accent-[#1A1816]"
        />
        <span className="text-[11px] font-medium uppercase tracking-wider text-[#B85C38]">
          After
        </span>
      </div>
    </div>
  );
}
