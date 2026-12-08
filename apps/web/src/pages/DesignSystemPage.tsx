import {
  Pebble,
  PebbleAmount,
  SketchBox,
  SketchButton,
  SketchCard,
  SketchDivider,
  SketchInput,
  SketchTag,
} from '../design-system';

const pebbleSizes = [16, 24, 32, 48, 80, 120, 200];

export function DesignSystemPage() {
  return (
    <div className="space-y-12">
      <header className="max-w-2xl space-y-3">
        <SketchTag tone="ink">Phase 1A</SketchTag>
        <h1 className="font-heading text-4xl font-semibold sm:text-5xl">
          Pebble design system
        </h1>
        <p className="text-lg leading-relaxed text-pencil">
          A small collection of sketch-inspired building blocks. The examples
          below are visual only; no product behavior is connected.
        </p>
      </header>

      <section aria-labelledby="pebble-scale-title" className="space-y-5">
        <SectionHeading
          description="One softly shaded Pebble mark, sized from 16 to 200 pixels."
          id="pebble-scale-title"
          title="Pebble mark"
        />
        <SketchBox className="bg-white/40">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-8">
            {pebbleSizes.map((size) => (
              <div
                className="flex min-w-12 flex-col items-center gap-2"
                key={size}
              >
                <Pebble size={size} />
                <span className="text-xs tabular-nums text-pencil">
                  {size}px
                </span>
              </div>
            ))}
          </div>
        </SketchBox>
      </section>

      <section aria-labelledby="amount-title" className="space-y-5">
        <SectionHeading
          description="Thousands separators, Fraunces numerals, and an accessible Pebble label."
          id="amount-title"
          title="Pebble amounts"
        />
        <div className="flex flex-wrap items-end gap-8">
          <PebbleAmount size={20} value={7} />
          <PebbleAmount size={28} value={1250} />
          <PebbleAmount size={40} value={1234567n} />
        </div>
      </section>

      <section aria-labelledby="boxes-title" className="space-y-5">
        <SectionHeading
          description="Double-stroked, slightly irregular outlines generated with Rough.js."
          id="boxes-title"
          title="Sketch boxes"
        />
        <div className="grid gap-5 md:grid-cols-2">
          <SketchBox>
            <h3 className="font-heading text-xl font-semibold">
              A hand-drawn frame
            </h3>
            <p className="mt-2 text-pencil">
              The two offset strokes keep the border light and human.
            </p>
          </SketchBox>
          <SketchCard>
            <h3 className="font-heading text-xl font-semibold">
              A sketch card
            </h3>
            <p className="mt-2 text-pencil">
              A paper surface, pencil outline, and a quiet shadow.
            </p>
          </SketchCard>
        </div>
      </section>

      <section aria-labelledby="buttons-title" className="space-y-5">
        <SectionHeading
          description="Primary and secondary actions, plus a disabled state. Hover and press are interactive."
          id="buttons-title"
          title="Buttons"
        />
        <div className="flex flex-wrap items-center gap-4">
          <SketchButton>Primary action</SketchButton>
          <SketchButton variant="secondary">Secondary action</SketchButton>
          <SketchButton disabled>Disabled action</SketchButton>
        </div>
      </section>

      <section aria-labelledby="inputs-title" className="space-y-5">
        <SectionHeading
          description="Visible keyboard focus, associated labels, and inline hint/error states."
          id="inputs-title"
          title="Inputs"
        />
        <div className="grid gap-6 md:grid-cols-2">
          <SketchInput
            className="sketch-focus-preview"
            label="Focused example"
            placeholder="Type something"
          />
          <SketchInput
            error="Please check this value."
            label="Error example"
            placeholder="A value with an issue"
          />
          <SketchInput
            hint="A short note below the field."
            label="Default example"
            placeholder="Your note"
          />
          <SketchInput
            disabled
            label="Disabled example"
            value="Not editable"
            readOnly
          />
        </div>
      </section>

      <section aria-labelledby="tags-title" className="space-y-5">
        <SectionHeading
          description="Muted tags use dark text; gray tones are reserved for decorative surfaces."
          id="tags-title"
          title="Tags"
        />
        <div className="flex flex-wrap items-center gap-3">
          <SketchTag>Paper</SketchTag>
          <SketchTag tone="pencil">Pencil</SketchTag>
          <SketchTag tone="ink">Ink</SketchTag>
        </div>
      </section>

      <section aria-labelledby="divider-title" className="space-y-5">
        <SectionHeading
          description="A light dashed rule to give content room to breathe."
          id="divider-title"
          title="Divider"
        />
        <SketchDivider />
      </section>
    </div>
  );
}

function SectionHeading({
  description,
  id,
  title,
}: {
  description: string;
  id: string;
  title: string;
}) {
  return (
    <div>
      <h2 className="font-heading text-2xl font-semibold" id={id}>
        {title}
      </h2>
      <p className="mt-1 text-pencil">{description}</p>
    </div>
  );
}
