from manifest import unpack_record


def _manifest_rows(lines, directory):
    for line in lines:
        depot, description = unpack_record(line)
        yield directory[depot], description
