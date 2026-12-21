import { renderHelpPage } from '../../../../../shared/ui/help-view.mjs';
export default function view(ctx) {
  return renderHelpPage(ctx, 'architecture', '地基各层怎么放、依赖怎么走、统一装配怎么接线。');
}
