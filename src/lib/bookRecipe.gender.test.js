import { describe, expect, it } from 'vitest';
import { buildRecipe } from './bookRecipe';

describe('hero gender in the story prompts', () => {
  const build = (gender) => JSON.stringify(buildRecipe({
    bookData: { title: 'Forest', language: 'hebrew', length: 'short' },
    characters: [{ id: 'h1', name: 'Maya', appearance: 'curly hair', ...(gender && { gender }) }],
    topic: 'Forest',
  }), (_key, value) => (typeof value === 'function' ? String(value) : value));

  it('names a girl as a girl and adds nothing when unknown', () => {
    expect(build('girl')).toContain('Maya (girl)');
    expect(build()).not.toContain('Maya (');
    expect(build('neutral')).not.toContain('Maya (');
  });
});
