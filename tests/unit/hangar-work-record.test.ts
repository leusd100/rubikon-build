import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HangarRealObject } from '../../app/components/angary/HangarRealObject';
import { EngineeringSignature } from '../../app/components/home-v2/EngineeringSignature';
import { homeProofCase, type HomeProofCase } from '../../app/data/homeProof';

const proof = homeProofCase!;
const record = proof.workRecord!;

function render(item: HomeProofCase) {
  return {
    home: renderToStaticMarkup(createElement(EngineeringSignature, { proof: item })).replace(/\s+/g, ' '),
    hangars: renderToStaticMarkup(createElement(HangarRealObject, { proof: item })),
  };
}

describe('hangar work record', () => {
  it('distinguishes the scope across the site from the one building in the photo', () => {
    const { home, hangars } = render(proof);
    expect(hangars).toContain('Один з ангарів для виробництва добрив');
    expect(hangars).toContain('href="/#hangar-work"');
    expect(home.match(/id="hangar-work"/g)).toHaveLength(1);
    const article = home.split('id="hangar-work"')[1].split('</article>')[0];
    expect(article).toContain('Досвід до створення RUBIKON BUILD');
    expect(article).toContain('Ангари для виробництва добрив');
    expect(article).toContain('Сергій Іванович Леус відповідав за виготовлення й монтаж усіх металоконструкцій ангарів');
    expect(article).toContain('заливання підлоги, обшивку стін і влаштування покрівлі');
    expect(article).toContain('Замовник прийняв роботи. Співпраця на цьому ж майданчику тривала ще рік.');
    expect(article.replace(/<[^>]*>/g, '')).not.toMatch(/\d/);
    expect(home).not.toContain(proof.caseId);
  });

  it.each([
    { ...proof, workRecord: undefined },
    { ...proof, workRecord: { ...record, outcome: '  ' } },
    { ...proof, provenance: 'rubikon' as const },
  ])('omits both the record and its link when the facts do not apply (%#)', (item) => {
    const { home, hangars } = render(item);
    for (const markup of [home, hangars]) {
      expect(markup).toContain(proof.attribution);
      expect(markup).not.toContain('hangar-work');
      expect(markup).not.toContain(record.responsibility);
    }
  });
});
