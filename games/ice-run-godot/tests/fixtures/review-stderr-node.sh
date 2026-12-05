#!/bin/sh
# Review fixture: stands in for a Node executable that fails at startup.
echo "REVIEW_STDERR_MARKER: simulated node startup failure" >&2
exit 3
