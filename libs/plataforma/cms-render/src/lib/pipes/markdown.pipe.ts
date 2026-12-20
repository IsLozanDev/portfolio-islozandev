import { Pipe, type PipeTransform } from '@angular/core';
import { convertirMarkdown } from '../utils/markdown';

@Pipe({ name: 'cmsMarkdown' })
export class MarkdownPipe implements PipeTransform {
  transform(texto: string | null | undefined): string {
    return texto ? convertirMarkdown(texto) : '';
  }
}
