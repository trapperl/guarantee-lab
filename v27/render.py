"""Fixed adapters around the consumers' public interfaces."""
import wcwidth.wcwidth  # Resolve the trace target before measuring the consumer.


def rows(text):
    from tabulate import tabulate

    return tabulate([[text, "end"], ["abcdef", "end"]], tablefmt="plain",
                    disable_numparse=True)


def single(text):
    from tabulate import tabulate

    return tabulate([[text]], tablefmt="plain", stralign="left", disable_numparse=True)


def _table(text):
    from prettytable import PrettyTable

    table = PrettyTable(["X"])
    table.add_row([text])
    return table


def grid(text):
    return _table(text).get_string()


def csv_text(text):
    return _table(text).get_csv_string()


def centered(text):
    from ftfy.formatting import display_center

    return display_center(text, 10, ".")


def minimum(text):
    from ftfy.formatting import display_ljust

    return display_ljust(text, 1, ".")
