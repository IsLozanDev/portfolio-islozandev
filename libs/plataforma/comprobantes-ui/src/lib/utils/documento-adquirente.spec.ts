import { documentoDelAdquirente } from './documento-adquirente';

describe('documentoDelAdquirente', () => {
  it('muestra el tipo y el número del documento', () => {
    expect(documentoDelAdquirente({ tipoDocumento: 'RUC', numero: '20131312955' })).toBe('RUC 20131312955');
  });

  it('los clientes varios (DOC_0) salen «Sin documento», no «DOC_0 0»', () => {
    expect(documentoDelAdquirente({ tipoDocumento: 'DOC_0', numero: '0' })).toBe('Sin documento');
  });
});
