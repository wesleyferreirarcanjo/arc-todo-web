import { describe, expect, it } from 'vitest';
import { copyFor } from './presentationCopy';

describe('copyFor', () => {
  it('picks Portuguese for pt tags and English otherwise', () => {
    expect(copyFor('pt-BR').open).toBe('Abrir apresentação');
    expect(copyFor('pt').next).toBe('Próximo');
    expect(copyFor('pt-PT').password).toBe('Senha');
    expect(copyFor('en-US').open).toBe('Open presentation');
    expect(copyFor('fr').next).toBe('Next');
    expect(copyFor(undefined).next).toBe('Next');
  });

  it('formats the slide counter label', () => {
    expect(copyFor('pt-BR').slideOf(3, 12)).toBe('Slide 3 de 12');
    expect(copyFor('en').slideOf(3, 12)).toBe('Slide 3 of 12');
  });
});
