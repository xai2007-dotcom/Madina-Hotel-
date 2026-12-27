import type { ElementType, Key } from 'react'
import * as react from 'react/jsx-dev-runtime'
import { translate } from './jsx-runtime'

export { Fragment } from 'react/jsx-dev-runtime'
export const jsxDEV = (type: ElementType, props: Record<string, unknown>, key: Key | undefined, isStatic: boolean, source?: react.JSXSource, self?: unknown) =>
  react.jsxDEV(type, translate(type, props), key, isStatic, source, self)
