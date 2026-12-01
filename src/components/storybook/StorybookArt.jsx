import '@/styles/storybook-surface.css';

export default function StorybookArt({ scene }) {
  return (
    <div className="storybook-surface__scene" aria-hidden="true">
      <img
        className="storybook-surface__art"
        src={`/images/spx/storybook/${scene}.webp`}
        width="740"
        height="490"
        alt=""
        decoding="async"
      />
    </div>
  );
}
