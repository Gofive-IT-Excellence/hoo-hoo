# Keep lightweight health, admin and metrics requests available during model I/O.
# post_fork also applies the setting when the existing master reloads its config.
def post_fork(server, worker):
    worker.cfg.set("threads", max(8, worker.cfg.threads))
    server.log.info("Request threads per worker: %s", worker.cfg.threads)
