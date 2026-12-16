import { ImagePlusIcon, SparklesIcon, XIcon } from 'lucide-react'
import { useRef } from 'react'

import { Hint } from '@/components/hint'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { imageUrl } from '@/lib/images'

/** A link's picture: chosen here, pasted or dropped on the form, or taken
 * from the site with "Get preview" (only ever when pressed). */
export function LinkImageField({
  image,
  busy,
  canPreview,
  onFiles,
  onPreview,
  onClear,
}: {
  image: string | null
  /** A picture is on its way. */
  busy: boolean
  /** There's a URL to look at. */
  canPreview: boolean
  onFiles: (files: Array<File>) => void
  onPreview: () => void
  onClear: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <Field>
      <FieldLabel htmlFor="link-image">Image</FieldLabel>
      {image && (
        <div className="relative">
          <img
            src={imageUrl(image)}
            alt=""
            className="max-h-40 w-full rounded-md border object-contain"
          />
          <Hint label="Remove the image">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Remove the image"
              className="absolute top-2 right-2"
              onClick={onClear}
            >
              <XIcon />
            </Button>
          </Hint>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          id="link-image"
          type="button"
          variant="outline"
          className="max-lg:h-9"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          <ImagePlusIcon data-icon="inline-start" />
          {image ? 'Replace…' : 'Choose…'}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="max-lg:h-9"
          disabled={busy || !canPreview}
          onClick={onPreview}
        >
          <SparklesIcon data-icon="inline-start" />
          Get preview
        </Button>
        {busy && <Spinner />}
      </div>
      <FieldDescription>
        Paste or drop one too. Get preview asks the site for its picture and
        description.
      </FieldDescription>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          onFiles(files)
        }}
      />
    </Field>
  )
}
