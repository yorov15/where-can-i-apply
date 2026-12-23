"""Учебный сервер браузерных проверок: отдаёт все модули и закрывается без сбоя."""
from http.server import ThreadingHTTPServer


class LocalServer(ThreadingHTTPServer):
    # Страница просит больше ста модулей сразу: очередь по умолчанию (5)
    # роняла часть соединений, и проверка краснела без ошибки на сайте.
    request_queue_size = 256
    daemon_threads = True

    def server_close(self):
        # Без остановки поток падал на закрытом сокете уже после зелёных проверок.
        self.shutdown()
        super().server_close()
