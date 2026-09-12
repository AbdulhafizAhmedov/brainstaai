'use client';

import React from 'react';

interface AppleHelloProps {
  className?: string;
}

export default function AppleHello({ className = '' }: AppleHelloProps) {
  return (
    <div className={`h-20 sm:h-24 w-full max-w-[280px] sm:max-w-[320px] flex items-center justify-center select-none pointer-events-none ${className}`}>
      <img
        src="/assets/apple-hello-multilingual.svg"
        alt="Hello"
        className="w-full h-full object-contain"
      />
    </div>
  );
}

