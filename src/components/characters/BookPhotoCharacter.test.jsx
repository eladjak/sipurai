import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { DRAWING, SOURCE, STORAGE_URL } from '../../test/book-photo-png';
import BookPhotoCharacter from './BookPhotoCharacter';
import CharacterPicker from '../shared/CharacterPicker';

const mocks = vi.hoisted(() => ({
  draw: vi.fn(), save: vi.fn(), list: vi.fn(async () => []), isRTL: false,
}));
vi.mock('@/components/i18n/i18nProvider', () => ({
  useI18n: () => ({ t: key => key, isRTL: mocks.isRTL }),
}));
vi.mock('@/entities/Character', () => ({ Character: { list: mocks.list } }));
vi.mock('@/lib/bookPhotoCharacter', async importOriginal => ({
  ...await importOriginal(),
  drawBookPhoto: mocks.draw,
  saveBookPhoto: mocks.save,
}));

const ownerId = 'parent';
const saved = { id: 'maya-id', name: 'Maya', created_by: ownerId, age: 33, primary_image_url: STORAGE_URL };
const source = new File(['synthetic photo'], 'original.jpg', { type: 'image/jpeg' });
const trigger = () => screen.getByRole('button', { name: /Create a character from a photo/ });
const generation = () => screen.getByRole('button', { name: /Illustrate this photo|Try another drawing/ });

function chooseAdult() {
  fireEvent.click(screen.getByRole('radio', { name: 'An adult' }));
  fireEvent.click(screen.getByRole('checkbox', { name: /permission to use this person/ }));
  selectSource();
}

function selectSource() {
  fireEvent.change(screen.getByLabelText('Choose a photo of one person'), { target: { files: [source] } });
}

beforeEach(() => {
  mocks.draw.mockReset().mockResolvedValue({ base64: DRAWING, style: 'watercolor' });
  mocks.save.mockReset().mockResolvedValue(saved);
  mocks.list.mockReset().mockResolvedValue([]);
  vi.stubGlobal('URL', Object.assign(class extends URL {}, {
    createObjectURL: vi.fn(() => 'blob:fixture'),
    revokeObjectURL: vi.fn(),
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  mocks.isRTL = false;
});

describe('photo character form', () => {
  it('only offers photo illustration when the feature is enabled for a signed-in user', () => {
    const { rerender } = render(<BookPhotoCharacter enabled />);
    expect(screen.queryByRole('button')).toBeNull();
    rerender(<BookPhotoCharacter ownerId={ownerId} enabled={false} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByLabelText('Choose a photo of one person')).toBeNull();
    expect(mocks.draw).not.toHaveBeenCalled();
  });

  it('previews a local choice and requires separate permission and guardian approval for a child', async () => {
    const pending = new Promise(() => {});
    mocks.draw.mockReturnValueOnce(pending);
    render(<BookPhotoCharacter ownerId={ownerId} bookStyle="watercolor" enabled />);
    fireEvent.click(trigger());
    const file = screen.getByLabelText('Choose a photo of one person');
    expect(screen.getByRole('radio', { name: 'An adult' })).toHaveFocus();
    expect(file).toBeDisabled();
    fireEvent.change(file, { target: { files: [source] } });
    expect(screen.queryByAltText('Preview of the chosen photo')).toBeNull();
    expect(screen.getByLabelText('Illustration style')).toHaveValue('watercolor');
    expect(screen.getByLabelText('Illustration style')).toBeDisabled();
    expect(generation()).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: 'A child' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /permission to use this person/ }));
    expect(generation()).toBeDisabled();
    expect(mocks.draw).not.toHaveBeenCalled();
    expect(file).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: /parent or legal guardian/ }));
    expect(file).toBeEnabled();
    selectSource();
    expect(screen.getByAltText('Preview of the chosen photo')).toHaveAttribute('src', 'blob:fixture');
    fireEvent.click(generation());
    expect(screen.getByRole('status')).toHaveTextContent('Drawing your character');
    expect(mocks.draw).toHaveBeenCalledWith(source, expect.objectContaining({
      style: 'watercolor', consent: { subject: 'child', permission: true, guardianApproval: true },
    }));
    const signal = mocks.draw.mock.calls[0][1].signal;
    fireEvent.click(screen.getByRole('button', { name: 'Continue without a photo' }));
    await waitFor(() => expect(trigger()).toHaveFocus());
    expect(signal.aborted).toBe(true);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fixture');
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('keeps the selected candidate on a failed redraw, then saves only the chosen version', async () => {
    const onSaved = vi.fn();
    mocks.draw
      .mockRejectedValueOnce(new Error('initial provider failure'))
      .mockResolvedValueOnce({ base64: DRAWING, style: 'watercolor' })
      .mockRejectedValueOnce(new Error('redo provider failure'))
      .mockResolvedValueOnce({ base64: SOURCE, style: 'watercolor' });
    render(<BookPhotoCharacter ownerId={ownerId} bookStyle="watercolor" enabled onSaved={onSaved} />);
    fireEvent.click(trigger());
    chooseAdult();
    fireEvent.click(generation());
    expect(await screen.findByRole('alert')).toHaveTextContent('The drawing couldn’t be made');
    expect(screen.queryByRole('button', { name: 'Save illustrated character' })).toBeNull();
    fireEvent.click(generation());
    const first = await screen.findByRole('radio', { name: 'Drawing 1' });
    expect(first).toBeChecked();
    expect(first).toHaveFocus();
    expect(screen.queryByAltText('Preview of the chosen photo')).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fixture');
    expect(generation()).toBeDisabled();
    selectSource();
    fireEvent.click(generation());
    expect(await screen.findByRole('alert')).toHaveTextContent('The drawing couldn’t be made');
    expect(first).toBeChecked();
    expect(mocks.save).not.toHaveBeenCalled();
    fireEvent.click(generation());
    expect(await screen.findByRole('radio', { name: 'Drawing 2' })).toBeChecked();
    fireEvent.click(first);
    fireEvent.change(screen.getByLabelText('Character name'), { target: { value: 'Maya' } });
    fireEvent.change(screen.getByLabelText(/Character age/), { target: { value: '33' } });
    const save = screen.getByRole('button', { name: 'Save illustrated character' });
    fireEvent.click(save);
    fireEvent.click(save);
    expect(await screen.findByText('Character saved to your library.')).toBeInTheDocument();
    expect(mocks.save).toHaveBeenCalledOnce();
    expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ base64: DRAWING }), expect.objectContaining({ ownerId, name: 'Maya', age: 33 }));
    expect(onSaved).toHaveBeenCalledWith(saved);
    expect(screen.queryByAltText('Preview of the chosen photo')).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fixture');
  });

  it('retains the same save attempt after failure and discards the source', async () => {
    mocks.save.mockRejectedValueOnce(new Error('storage offline'));
    render(<BookPhotoCharacter ownerId={ownerId} enabled draft={{ name: 'Maya' }} />);
    fireEvent.click(trigger());
    chooseAdult();
    fireEvent.click(generation());
    const save = await screen.findByRole('button', { name: 'Save illustrated character' });
    fireEvent.click(save);
    expect(await screen.findByRole('alert')).toHaveTextContent('The character couldn’t be saved');
    expect(screen.queryByAltText('Preview of the chosen photo')).toBeNull();
    expect(screen.getByRole('radio', { name: 'Drawing 1' })).toBeChecked();
    fireEvent.click(save);
    expect(await screen.findByText('Character saved to your library.')).toBeInTheDocument();
    expect(mocks.save.mock.calls[0][1].attempt).toBe(mocks.save.mock.calls[1][1].attempt);
  });

  it('renders Hebrew with an RTL container and a labeled keyboard-focusable input', () => {
    mocks.isRTL = true;
    render(<BookPhotoCharacter ownerId={ownerId} enabled />);
    const button = screen.getByRole('button', { name: /יצירת דמות מתמונה/ });
    expect(button.closest('section')).toHaveAttribute('dir', 'rtl');
    fireEvent.click(button);
    expect(screen.getByRole('radio', { name: 'אדם בוגר' })).toHaveFocus();
    expect(screen.getByLabelText('בחירת תמונה של אדם אחד')).toBeDisabled();
  });

  it('adds a saved Character to the actual wizard picker once and preserves the previous selection', async () => {
    vi.stubEnv('VITE_PHOTO_CHARACTER_ENABLED', 'true');
    const initial = { id: 'custom-existing', name: 'Sam', traits: '' };
    function WizardPicker() {
      const [characters, setCharacters] = useState([initial]);
      return <>
        <CharacterPicker ownerId={ownerId} bookStyle="watercolor" selectedCharacters={characters}
          onCharactersChange={setCharacters} language="english" isRTL={false} />
        <output aria-label="Current cast">{characters.map(character => `${character.id}:${character.name}`).join(', ')}</output>
      </>;
    }
    render(<WizardPicker />);
    fireEvent.click(trigger());
    chooseAdult();
    fireEvent.click(generation());
    expect(await screen.findByRole('radio', { name: 'Drawing 1' })).toBeChecked();
    fireEvent.change(screen.getByLabelText('Character name'), { target: { value: 'Maya' } });
    mocks.list.mockResolvedValue([saved]);
    fireEvent.click(screen.getByRole('button', { name: 'Save illustrated character' }));
    await waitFor(() => expect(screen.getByLabelText('Current cast')).toHaveTextContent('custom-existing:Sam, entity_maya-id:Maya'));
    expect(mocks.save).toHaveBeenCalledOnce();
    expect(mocks.list).toHaveBeenCalled();
  });
});
