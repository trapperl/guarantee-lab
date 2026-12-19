def unpack_record(record):
    depot, description = record.split(" / ", 1)
    return [depot, description]
