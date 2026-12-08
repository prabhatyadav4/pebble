import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/global-exception.filter';
import { RequestLoggingMiddleware } from './common/request-logging.middleware';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const requestLogger = app.get(RequestLoggingMiddleware);
  const config = app.get(ConfigService);

  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: config.get<string>('WEB_ORIGIN', 'http://localhost:5173'),
    credentials: true,
  });
  app.use(requestLogger.use.bind(requestLogger));
  app.useGlobalFilters(new GlobalExceptionFilter());

  const port = config.get<number>('PORT', 3000);
  await app.listen(port);
}

void bootstrap();
