// A01 层公开面聚合（由 index.mjs 纯桶文件重导出）：标准组件声明式 API 与无头组件清单。
import manifest from '../contracts/headless-components.json' with { type: 'json' };
import { Button } from './button.mjs';
import { Table } from './table.mjs';
import { Input } from './input.mjs';
import { Textarea } from './textarea.mjs';
import { Checkbox } from './checkbox.mjs';
import { Select } from './select.mjs';
import { Field } from './field.mjs';
import { Dialog } from './dialog.mjs';
import { Tabs } from './tabs.mjs';
import { Tag } from './tag.mjs';
import { Tooltip } from './tooltip.mjs';
import { Toast } from './toast.mjs';
import { CounterBadge } from './counter-badge.mjs';
import { Popover } from './popover.mjs';
import { Menu } from './menu.mjs';
import { Row } from './row.mjs';

export { Button, Table, Input, Textarea, Checkbox, Select, Field, Dialog, Tabs, Tag, Tooltip, Toast, CounterBadge, Popover, Menu, Row };

export const STANDARD_COMPONENTS = Object.freeze({
  button: Button,
  table: Table,
  input: Input,
  textarea: Textarea,
  checkbox: Checkbox,
  select: Select,
  field: Field,
  dialog: Dialog,
  tabs: Tabs,
  tag: Tag,
  tooltip: Tooltip,
  toast: Toast,
  'counter-badge': CounterBadge,
  popover: Popover,
  menu: Menu,
});

export const HEADLESS_MANIFEST = manifest;
export const HEADLESS_COMPONENTS = manifest.components;
export const HEADLESS_PROTOCOLS = manifest.protocols;
