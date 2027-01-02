const LIBS = [
  'kernel',
  'kernel-infra',
  'eventos',
  'archivos',
  'auditoria',
  'catalogos',
  'cms',
  'comprobantes',
  'correlativos',
  'edge',
  'identidad',
  'notificaciones',
  'observabilidad',
  'observabilidad-arranque',
  'org',
  'parametros',
  'personas',
  'secretos',
  'seguridad',
];

export default {
  rootDir: '.',
  testMatch: ['<rootDir>/test/**/*.spec.ts'],
  extensionsToTreatAsEsm: ['.ts'],
  resolver: '<rootDir>/jest.resolver.cjs',
  // Las trece libs con eventos y lo que ellas importan entre sí.
  moduleNameMapper: {
    ...Object.fromEntries(LIBS.map((lib) => [`^@vitrina/plataforma/${lib}$`, `<rootDir>/../${lib}/src/index.ts`])),
    '^@vitrina/shared/contracts$': '<rootDir>/../../shared/contracts/src/index.ts',
    '^@vitrina/shared/util$': '<rootDir>/../../shared/util/src/index.ts',
  },
  testTimeout: 30_000,
  transform: { '^.+\\.ts$': ['ts-jest', { useESM: true, tsconfig: '<rootDir>/tsconfig.spec.json' }] },
};
