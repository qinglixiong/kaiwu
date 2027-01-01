/**
 * React 薄绑定：注入 createElement / Fragment，不 import React。
 * 结构与 console / topnav 的绑定同形，DOM 契约（格子 + `data-kw-region` / `data-kw-slot` 锚点）保持一致。
 */

import type { PartitionShellModel } from '../assembly.ts';
import { createPartitionModel } from '../assembly.ts';
import type { PartitionLayout } from '../declaration.ts';
import type { ShellBreakpoint } from '../../../../../../public/contracts/shell-slots/src/index.ts';

export interface PartitionReactApi {
  readonly createElement: (type: unknown, props?: unknown, ...children: unknown[]) => unknown;
  readonly Fragment: unknown;
}

export interface PartitionShellProps {
  readonly layout: PartitionLayout;
  readonly breakpoint?: ShellBreakpoint;
}

export function createPartitionShellBinding(React: PartitionReactApi) {
  return function PartitionShell(props: PartitionShellProps) {
    const model: PartitionShellModel = createPartitionModel(props.layout, props.breakpoint ?? 'desktop');
    return React.createElement(
      'div',
      {
        className: 'kw-pt',
        'data-kw-partition': model.layoutId,
        'data-kw-breakpoint': model.breakpoint,
        style: model.style,
      },
      ...model.cells.map((cell) =>
        React.createElement(
          'section',
          {
            key: cell.regionId,
            className: `kw-pt-region ${cell.className}`,
            'data-kw-region': cell.regionId,
            'data-kw-region-role': cell.role,
          },
          React.createElement('span', { className: 'kw-pt-region-label' }, cell.label),
          ...cell.slots.map((slot) =>
            React.createElement(
              'span',
              { key: slot.id, className: 'kw-pt-slot', 'data-kw-slot': slot.id },
              slot.presentation,
            ),
          ),
        ),
      ),
      ...(model.floating.length > 0
        ? [
          React.createElement(
            'div',
            { key: '__floating', className: 'kw-pt-floating', 'data-kw-floating': '' },
            ...model.floating.map((slot) =>
              React.createElement(
                'span',
                { key: slot.id, className: 'kw-pt-slot', 'data-kw-slot': slot.id },
                slot.presentation,
              ),
            ),
          ),
        ]
        : []),
    );
  };
}
