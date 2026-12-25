import React from 'react';

interface LostLinkLogoProps {
  variant?: 'wordmark' | 'mark';
  tone?: 'default' | 'light' | 'mono';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Original lostlink. geometric linked-loop brand emblem & wordmark.
 * Communicates connection, discovery, and safe return using forest green (#163D30)
 * and lime accent (#DAF69A).
 */
export const LostLinkLogo: React.FC<LostLinkLogoProps> = ({
  variant = 'wordmark',
  tone = 'default',
  size = 'md',
  className = '',
}) => {
  const markSize = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';
  const textSize =
    size === 'sm' ? 'text-[17px]' : size === 'lg' ? 'text-2xl' : 'text-[20px]';

  const bgFill =
    tone === 'light'
      ? 'fill-[#DAF69A]'
      : tone === 'mono'
      ? 'fill-current'
      : 'fill-[#163D30] dark:fill-[#DAF69A]';

  const primaryStroke =
    tone === 'light'
      ? 'stroke-[#102F25]'
      : tone === 'mono'
      ? 'stroke-white dark:stroke-[#111713]'
      : 'stroke-[#DAF69A] dark:stroke-[#102F25]';

  const secondaryStroke =
    tone === 'light'
      ? 'stroke-[#163D30]'
      : tone === 'mono'
      ? 'stroke-white/75 dark:stroke-[#111713]/75'
      : 'stroke-[#F5F3EB] dark:stroke-[#163D30]';

  const wordmarkColor =
    tone === 'light'
      ? 'text-[#EEF3EC]'
      : tone === 'mono'
      ? 'text-current'
      : 'text-[#163D30] dark:text-[#EEF3EC]';

  const dotColor =
    tone === 'light'
      ? 'text-[#DAF69A]'
      : tone === 'mono'
      ? 'text-current'
      : 'text-[#52645A] dark:text-[#DAF69A]';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${markSize} shrink-0`}
        aria-hidden="true"
      >
        <rect width="36" height="36" rx="10" className={bgFill} />
        {/* Lower-left recovery loop */}
        <path
          d="M15.8 21.8L13.6 24C11.9 25.7 9.2 25.7 7.5 24C5.8 22.3 5.8 19.6 7.5 17.9L11.4 14C13.1 12.3 15.8 12.3 17.5 14"
          strokeWidth="2.6"
          strokeLinecap="round"
          className={secondaryStroke}
          transform="translate(2.5 1.5)"
        />
        {/* Upper-right linked loop */}
        <path
          d="M15.2 14.2L17.4 12C19.1 10.3 21.8 10.3 23.5 12C25.2 13.7 25.2 16.4 23.5 18.1L19.6 22C17.9 23.7 15.2 23.7 13.5 22"
          strokeWidth="2.6"
          strokeLinecap="round"
          className={primaryStroke}
          transform="translate(2.5 1.5)"
        />
      </svg>

      {variant === 'wordmark' && (
        <span
          className={`font-display font-extrabold tracking-[-0.035em] leading-none ${textSize} ${wordmarkColor}`}
        >
          lostlink<span className={dotColor}>.</span>
        </span>
      )}
    </span>
  );
};
