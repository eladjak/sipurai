import { describe, expect, it } from 'vitest';
import { buildRecipe } from '../bookRecipe';

describe('picture-book generation recipe', () => {
  const bookData = { title: 'הֶחָבֵר הַנִּסְתָּר', language: 'hebrew', genre: 'adventure' };

  it('uses the supplied opening and separates the first illustration from the cover', () => {
    const recipe = buildRecipe({ bookData, scenes: [{ description: 'A cardboard rocket lands in a pomegranate orchard' }] });
    const body = recipe.imagePrompt({ image_prompt: 'A child steps out beside the orchard gate' }, 1);

    expect(recipe.coverPrompt).toContain('cardboard rocket');
    expect(recipe.coverPrompt).toContain('הֶחָבֵר הַנִּסְתָּר');
    expect(body).toContain('distinct from the cover');
    expect(body).toContain('orchard gate');
    expect(body).toContain('quiet lower quarter');
    expect([0, 1, 2, 3].map(recipe.layoutFor)).toEqual(['cover', 'image_full', 'image_full', 'image_full']);
  });

  it('asks for contextual vowel points only for generated Hebrew titles', () => {
    expect(buildRecipe({ bookData }).outlinePrompt).toContain('הֶחָבֵר הַנִּסְתָּר');
    expect(buildRecipe({ bookData: { title: 'The Hidden Friend', language: 'english' } }).outlinePrompt).not.toContain('נקד');
    expect(buildRecipe({ bookData }).approvedTitle).toBe(bookData.title);
    expect(buildRecipe({ bookData: { title: 'החבר הנסתר', language: 'hebrew' } }).selectTitle('הֶחָבֵר הַנִּסְתָּר')).toBe('הֶחָבֵר הַנִּסְתָּר');
    expect(buildRecipe({ bookData: { title: 'The Friend', language: 'english' } }).selectTitle('Another title')).toBe('The Friend');
  });
});

it('uses stable story-specific cover framing and a different opening framing', () => {
  const inputs = { bookData: { title: 'אורי והדרקון', language: 'hebrew' }, scenes: [{ description: 'A dragon hides under a bridge' }] };
  const first = buildRecipe(inputs);
  const resumed = buildRecipe(inputs);
  expect(first.coverPrompt).toBe(resumed.coverPrompt);
  expect(first.imagePrompt({ image_prompt: 'bridge' }, 1)).toBe(resumed.imagePrompt({ image_prompt: 'bridge' }, 1));
  const covers = Array.from({ length: 20 }, (_, i) => buildRecipe({ ...inputs, bookData: { ...inputs.bookData, title: `Story ${i}` } }).coverPrompt.match(/Use (.*?) and a silhouette/)[1]);
  expect(new Set(covers).size).toBeGreaterThan(1);
});

describe('private character drawing references', () => {
  const drawing = '/api/img?p=generated%2Fphoto-characters%2Fhero.png';
  const bookData = { title: 'The adventure', art_style: 'watercolor' };

  it('keeps only the first eligible drawing in the private recipe and restores it after serialization', () => {
    const recipe = buildRecipe({ bookData, characters: [
      { name: 'Text only' },
      { name: 'Maya', avatar: drawing, art_style: 'cartoon', sourcePhoto: 'blob:source' },
      { name: 'Ari', primary_image_url: '/api/img?p=generated/photo-characters/other.png' },
    ] });
    recipe.applyCastSheet([{ name: 'Maya', description: 'A red hat' }]);

    const checkpoint = JSON.stringify(recipe.checkpointInputs());
    expect(checkpoint).toContain(drawing);
    expect(checkpoint).not.toMatch(/blob:source|other\.png/);
    expect(JSON.stringify(recipe.bookFields)).not.toContain(drawing);

    const resumed = buildRecipe(JSON.parse(checkpoint));
    expect(resumed.coverCharacterReferenceUrl).toBe(drawing);
    expect(resumed.coverPrompt).toContain('identity of "Maya"');
    expect(resumed.coverPrompt).toContain('watercolor style');
    expect(resumed.coverPrompt).toContain('A red hat');
    expect(resumed.coverPrompt).not.toContain('cartoon');
  });

  it('keeps drawing URLs out of the book row even when supplied in its cast', () => {
    const characters = [{ name: 'Maya', primary_image_url: drawing }];
    const recipe = buildRecipe({ bookData: { ...bookData, selectedCharacters: characters }, characters });

    expect(recipe.coverCharacterReferenceUrl).toBe(drawing);
    expect(recipe.bookFields.selectedCharacters).toEqual([{ name: 'Maya' }]);
    expect(characters[0].primary_image_url).toBe(drawing);
  });

  it.each([
    'https://external.test/api/img?p=generated/photo-characters/hero.png',
    '//external.test/api/img?p=generated/photo-characters/hero.png',
    'blob:source',
    'data:image/png;base64,PAYLOAD',
    '/api/img?p=generated/hero.png',
    '/api/img?p=generated/photo-characters/extra/hero.png',
    '/api/img?p=generated/photo-characters/%2e%2e%2Fhero.png',
    '/api/img?p=generated/photo-characters/hero.jpg',
    `${drawing}&p=uploads/other.png`,
    `${drawing}#fragment`,
  ])('ignores an ineligible character URL (%s)', (avatar) => {
    const recipe = buildRecipe({ bookData, characters: [{ name: 'Maya', avatar }] });
    expect(recipe.coverCharacterReferenceUrl).toBeUndefined();
    expect(recipe.checkpointInputs()).not.toHaveProperty('coverCharacterReference');
    expect(JSON.stringify(recipe.checkpointInputs())).not.toContain(avatar);

    const resumed = buildRecipe({ ...recipe.checkpointInputs(), coverCharacterReference: { url: avatar, characterIndex: 0 } });
    expect(resumed.coverCharacterReferenceUrl).toBeUndefined();
  });
});
