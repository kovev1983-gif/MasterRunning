import { tr } from './domain/i18n.ts';
import { FitMessageReaderError } from 'fit-file-parser/raw';
import { fitRuns } from './domain/fit';

self.onmessage = (event: MessageEvent<ArrayBuffer>) => {
  try {
    self.postMessage({ runs: fitRuns(event.data) });
  } catch (error) {
    const reason =
      error instanceof Error &&
      !(error instanceof FitMessageReaderError || error instanceof TypeError)
        ? error.message
        : tr('Не удалось прочитать FIT. Экспортируй тренировку из приложения ещё раз.');
    self.postMessage({ error: reason });
  }
};
