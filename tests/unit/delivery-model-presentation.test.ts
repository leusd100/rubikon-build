import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { deliveryModel } from '../../app/data/deliveryModel';
import { directionPages } from '../../app/data/directionPages';
import * as navigation from '../../app/data/navigation';
import { formatFromCooperation } from '../../app/lib/deliveryModel';
import {
  cooperationOptions,
  entryPoints,
  faqAnswerText,
  formatCards,
  inquirySuccessMessage,
  turnkeyAnswer,
} from '../../app/lib/deliveryModelPresentation';

const LABELS = ['Комплексна реалізація', 'Окремий підряд', 'Субпідряд'];
// Files wired to the model in PR 2; none of them may retype a format label.
const MODEL_CONSUMERS = [
  'app/page.tsx',
  'app/components/DirectionCards.tsx',
  'app/components/ConversationSection.tsx',
  'app/components/ProjectInquiryForm.tsx',
  'app/components/inquiry/InquiryProjectFields.tsx',
  'app/napryamky/page.tsx',
  'app/yak-pratsyuiemo/page.tsx',
];
const MODEL_FILE = path.join('app', 'data', 'deliveryModel.ts');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) return sourceFiles(file);
    return /\.(ts|tsx)$/.test(name) ? [file] : [];
  });
}

describe('delivery model presentation: formats', () => {
  it('gives the homepage exactly the three model formats, numbered in order', () => {
    expect(formatCards()).toEqual(
      deliveryModel.formats.map((format, index) => ({ id: format.id, number: `0${index + 1}`, title: format.label, text: format.summary })),
    );
    expect(formatCards().map((card) => card.title)).toEqual(LABELS);
  });

  it('offers the three labels for «Формат співпраці», and each maps back to its format', () => {
    expect(cooperationOptions()).toEqual(LABELS);
    expect(cooperationOptions().map((label) => formatFromCooperation(label))).toEqual(['comprehensive', 'work-package', 'subcontract']);
  });

  it('keeps values stored before v1 readable without guessing the ambiguous one', () => {
    expect(formatFromCooperation('Об’єкт під ключ')).toBe('comprehensive');
    expect(formatFromCooperation('Окремий етап робіт')).toBe('work-package');
    expect(formatFromCooperation('Підряд або субпідряд')).toBeNull();
    expect(cooperationOptions()).not.toContain('Підряд або субпідряд');
  });
});

describe('delivery model presentation: entry points', () => {
  it('shows what the visitor already has as four entry points with their start stage', () => {
    expect(entryPoints()).toEqual([
      { id: 'task-only', label: 'Лише задача', startStageTitle: 'Запит' },
      { id: 'site-inputs', label: 'Вихідні дані й майданчик', startStageTitle: 'Вихідні дані' },
      { id: 'concept', label: 'Концепція', startStageTitle: 'Склад робіт і бюджет' },
      {
        id: 'design-docs',
        label: 'Проєкт або робоча документація',
        startStageTitle: 'Склад робіт і бюджет',
        startNote: deliveryModel.entryStates[3].startNote,
      },
    ]);
  });
});

describe('delivery model presentation: frozen statements', () => {
  it('ends the inquiry saved state with what the first-contact statement says happens next, verbatim', () => {
    const message = inquirySuccessMessage();
    const [request, ...next] = deliveryModel.statements.firstContact.split(/(?<=[.!?])\s+/);
    expect(message).toBe(`Дякуємо! Запит надіслано. ${next.join(' ')}`);
    // After sending, the form no longer asks the visitor to tell it what they have just sent
    expect(message).not.toContain(request);
  });

  it('answers «під ключ» with the agreed scope and keeps separately ordered work outside it', () => {
    const answer = turnkeyAnswer();

    expect(answer).toContain(`«${LABELS[0]}»`);
    expect(answer).toContain('Проєкт та дозволи замовник забезпечує окремо');
    expect(answer).toContain('Роботи, які замовник замовляє окремо, залишаються поза погодженим обсягом RUBIKON.');
    expect(answer).not.toMatch(/під ключ|гаранті|штат|генеральн/i);
  });

  it('writes the /angary «під ключ» answer from the model and passes plain answers through', () => {
    const turnkey = directionPages.angary.faq?.items.find(([question]) => question === 'Чи будуєте ангари під ключ?');

    expect(turnkey?.[1]).toEqual({ deliveryModelAnswer: 'turnkey' });
    expect(faqAnswerText({ deliveryModelAnswer: 'turnkey' })).toBe(turnkeyAnswer());
    expect(faqAnswerText('Звичайна відповідь.')).toBe('Звичайна відповідь.');
    // /angary «Хто готує проєкт ангара?» and «Хто закуповує матеріали?» answer with the frozen statements, verbatim
    expect(faqAnswerText({ deliveryModelAnswer: 'design' })).toBe(deliveryModel.statements.design);
    expect(faqAnswerText({ deliveryModelAnswer: 'materials' })).toBe(deliveryModel.statements.materials);
  });
});

describe('delivery model presentation: single source of truth', () => {
  it('leaves format labels to the model on the homepage, in the form and on /napryamky', () => {
    for (const file of MODEL_CONSUMERS) {
      const source = readFileSync(file, 'utf8');
      for (const label of LABELS) expect(source, `${file}: ${label}`).not.toContain(label);
    }
  });

  it('keeps no local copy of a frozen statement anywhere in app/', () => {
    const statements = Object.values(deliveryModel.statements);
    for (const file of sourceFiles('app')) {
      if (file === MODEL_FILE) continue;
      const source = readFileSync(file, 'utf8');
      for (const statement of statements) expect(source, file).not.toContain(statement);
    }
  });

  it('never names «генеральний підряд» outside the model’s internal contract term', () => {
    for (const file of sourceFiles('app')) {
      if (file === MODEL_FILE) continue;
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/генеральн\S*\s+підряд/i);
    }
  });

  it('sends «Як працюємо» to /yak-pratsyuiemo, and that page exists', () => {
    expect(navigation.siteRoutes.process).toBe('/yak-pratsyuiemo');
    expect(navigation.primaryNavigation.find((item) => item.label === 'Як працюємо')?.href).toBe('/yak-pratsyuiemo');
    expect(existsSync('app/yak-pratsyuiemo/page.tsx')).toBe(true);
  });
});
