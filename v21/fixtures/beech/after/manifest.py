def unpack_record(record):
    divider = " :: " if " :: " in record else " / "
    depot, description = record.split(divider, 1)
    return [depot, description]
