import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'LostLink — Campus Lost & Found',
    short_name: 'lostlink.',
    description:
      "Lost doesn't mean gone. Your campus has your back — report lost or found belongings at IILM University, discover matches, and arrange safe desk handovers.",
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: '#F5F3EB',
    theme_color: '#163D30',
    categories: ['education', 'utilities', 'lifestyle'],
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'I lost something',
        short_name: 'Lost item',
        url: '/report/lost',
      },
      {
        name: 'I found something',
        short_name: 'Found item',
        url: '/report/found',
      },
      {
        name: 'Explore campus',
        short_name: 'Explore',
        url: '/discover',
      },
    ],
  };
}
