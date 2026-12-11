import React from 'react';
import type { CatMood } from '../types';

interface CatMascotProps {
  mood?: CatMood;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  sm: 'w-12 h-12',
  md: 'w-20 h-20',
  lg: 'w-28 h-28',
};

export const CatMascot: React.FC<CatMascotProps> = ({
  mood = 'idle',
  size = 'md',
  className = '',
}) => {
  const isListening = mood === 'listening';
  const isHappy = mood === 'happy' || mood === 'proud';
  const isThinking = mood === 'thinking' || mood === 'curious';

  return (
    <div className={`relative inline-flex items-center justify-center ${SIZE_MAP[size]} ${className}`}>
      {isListening && (
        <span className="absolute inset-0 rounded-full bg-orange-400/25 animate-pulse-ring" />
      )}
      <svg
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`w-full h-full drop-shadow-sm ${mood === 'idle' || isHappy ? 'animate-float-gentle' : ''}`}
        aria-label="猫猫学伴"
      >
        {/* Background soft circle */}
        <circle cx="60" cy="62" r="52" fill="#FEF3C7" />

        {/* Left & Right Ears */}
        <path
          d="M25 52 L20 20 L48 34 Z"
          fill="#F59E0B"
          stroke="#78350F"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path d="M27 45 L24 27 L41 35 Z" fill="#FDE68A" />

        <path
          d="M95 52 L100 20 L72 34 Z"
          fill="#F59E0B"
          stroke="#78350F"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path d="M93 45 L96 27 L79 35 Z" fill="#FDE68A" />

        {/* Head */}
        <ellipse
          cx="60"
          cy="66"
          rx="40"
          ry="35"
          fill="#FBBF24"
          stroke="#78350F"
          strokeWidth="3"
        />

        {/* Forehead stripes */}
        <path d="M54 33 L54 43" stroke="#B45309" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M60 31 L60 45" stroke="#B45309" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M66 33 L66 43" stroke="#B45309" strokeWidth="3.5" strokeLinecap="round" />

        {/* Cheek blush */}
        <ellipse cx="34" cy="72" rx="6" ry="3.5" fill="#FB7185" opacity={isHappy ? '0.65' : '0.35'} />
        <ellipse cx="86" cy="72" rx="6" ry="3.5" fill="#FB7185" opacity={isHappy ? '0.65' : '0.35'} />

        {/* Eyes */}
        {isHappy ? (
          <>
            <path d="M38 61 Q44 54 50 61" stroke="#451A03" strokeWidth="3.5" strokeLinecap="round" fill="none" />
            <path d="M70 61 Q76 54 82 61" stroke="#451A03" strokeWidth="3.5" strokeLinecap="round" fill="none" />
          </>
        ) : isThinking ? (
          <>
            <circle cx="44" cy="60" r="5" fill="#451A03" />
            <circle cx="46" cy="58" r="1.8" fill="#FFFFFF" />
            <circle cx="76" cy="58" r="5" fill="#451A03" />
            <circle cx="78" cy="56" r="1.8" fill="#FFFFFF" />
          </>
        ) : (
          <>
            <circle cx="44" cy="61" r={isListening ? '5.8' : '5'} fill="#451A03" />
            <circle cx="46" cy="59" r="2" fill="#FFFFFF" />
            <circle cx="76" cy="61" r={isListening ? '5.8' : '5'} fill="#451A03" />
            <circle cx="78" cy="59" r="2" fill="#FFFFFF" />
          </>
        )}

        {/* Nose */}
        <path d="M56 68 L64 68 L60 72 Z" fill="#EC4899" />

        {/* Mouth */}
        {mood === 'comfort' ? (
          <path d="M53 77 Q60 80 67 77" stroke="#451A03" strokeWidth="2.8" strokeLinecap="round" fill="none" />
        ) : isListening ? (
          <circle cx="60" cy="78" r="3.5" fill="#78350F" />
        ) : (
          <path
            d="M52 75 Q56 80 60 75 Q64 80 68 75"
            stroke="#451A03"
            strokeWidth="2.8"
            strokeLinecap="round"
            fill="none"
          />
        )}

        {/* Whiskers */}
        <path d="M18 65 L31 67" stroke="#78350F" strokeWidth="2" strokeLinecap="round" />
        <path d="M17 73 L30 72" stroke="#78350F" strokeWidth="2" strokeLinecap="round" />
        <path d="M102 65 L89 67" stroke="#78350F" strokeWidth="2" strokeLinecap="round" />
        <path d="M103 73 L90 72" stroke="#78350F" strokeWidth="2" strokeLinecap="round" />

        {/* Mood accessories */}
        {mood === 'proud' && (
          <path
            d="M92 22 L95 28 L101 29 L96 33 L97 39 L92 36 L87 39 L88 33 L83 29 L89 28 Z"
            fill="#F97316"
          />
        )}
        {isThinking && (
          <g fill="#6366F1">
            <circle cx="96" cy="24" r="3" />
            <circle cx="104" cy="17" r="4.5" />
          </g>
        )}
        {isListening && (
          <g stroke="#EA580C" strokeWidth="2.5" strokeLinecap="round">
            <path d="M12 48 Q8 56 12 64" />
            <path d="M108 48 Q112 56 108 64" />
          </g>
        )}
      </svg>
    </div>
  );
};
