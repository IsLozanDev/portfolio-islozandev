import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { authInterceptor, provideAuth } from '@vitrina/shared/auth';
import { erroresHttpInterceptor, provideOverlaysApilados, provideVolverA } from '@vitrina/shared/shell';
import { environment } from '../environments/environment';
import { appRoutes } from './app.routes';
import { iniciarInsigniasSoporte } from './iniciar-insignias-soporte';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(appRoutes),
    provideHttpClient(withInterceptors([authInterceptor, erroresHttpInterceptor])),
    provideAuth({ ...environment.auth, origenesDeRetorno: Object.keys(environment.origenesVolverA) }),
    provideVolverA(environment.origenesVolverA),
    provideOverlaysApilados(),
    // Spec 18: solicitudes de soporte pendientes junto a «Soporte» en el menú.
    iniciarInsigniasSoporte(),
  ],
};
