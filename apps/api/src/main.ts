import { StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { config } from './config.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // L'application mobile n'est pas soumise à CORS ; ceci sert à la version web d'Expo en développement.
  app.enableCors();
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableShutdownHooks();
  await app.listen(config.port, '0.0.0.0');
}
await bootstrap();
