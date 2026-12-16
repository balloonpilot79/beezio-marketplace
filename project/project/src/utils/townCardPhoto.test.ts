import { describe, expect, it } from 'vitest';
import { townCardPhoto } from './townCardPhoto';

describe('photo-first cards for every town', () => {
  it('skips missing, placeholder, and nonpublic images without losing the next real photo', () => {
    expect(townCardPhoto(undefined, '', '/api/placeholder/300/200', 'https://beezio.co/bumblebee.svg?v=2',
      'https://images.example/no-image.jpg', 'data:image/png;base64,abc', '//images.example/photo.jpg',
      'https://user:pass@images.example/photo.jpg', ' /daytona-market/shop.webp ')).toBe('/daytona-market/shop.webp');
  });
  it('requires a photo and accepts published media', () => {
    expect(townCardPhoto('/%70laceholder.svg', '/bumblebee.svg')).toBeUndefined();
    expect(townCardPhoto('https://media.example/food.webp')).toBe('https://media.example/food.webp');
  });
});
