import type { MetadataRoute } from 'next';
import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE } from '@/config/constants';

/** PWA manifest - lets supported browsers install MediReach to the home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${APP_NAME} — ${APP_TAGLINE}`,
    short_name: APP_NAME,
    description: APP_DESCRIPTION,
    start_url: '/',
    display: 'standalone',
    background_color: '#f6f8fb',
    theme_color: '#1565d8',
    orientation: 'portrait',
    categories: ['health', 'medical'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
