import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PageImageEditor from './PageImageEditor';

describe('PageImageEditor', () => {
  it('renders Hebrew prompt tags in RTL mode with accessible touch targets', () => {
    const onPromptChange = vi.fn();
    render(
      <PageImageEditor
        currentPageImagePrompt=""
        onPromptChange={onPromptChange}
        onRegenerateImage={vi.fn()}
        isGenerating={false}
        isRTL
        t={(key) => key}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /book\.editPageImage/i }));

    const characterBtn = screen.getByRole('button', { name: '+דמות' });
    expect(characterBtn.className).toContain('min-h-11');
    fireEvent.click(characterBtn);
    expect(onPromptChange).toHaveBeenCalledWith('דמות: ');
  });

  it('announces replaced image with role status and 44px restore button', () => {
    const onRestorePreviousImage = vi.fn();
    render(
      <PageImageEditor
        currentPageImagePrompt="forest"
        onPromptChange={vi.fn()}
        onRegenerateImage={vi.fn()}
        canRestorePreviousImage
        onRestorePreviousImage={onRestorePreviousImage}
        isGenerating={false}
        isRTL
        t={(key) => key}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /book\.editPageImage/i }));

    const status = screen.getByRole('status');
    expect(status.textContent).toContain('book.imageReplaced');
    const restoreBtn = screen.getByRole('button', { name: /book\.restorePreviousImage/i });
    expect(restoreBtn.className).toContain('min-h-11');
    fireEvent.click(restoreBtn);
    expect(onRestorePreviousImage).toHaveBeenCalledOnce();
  });
});
