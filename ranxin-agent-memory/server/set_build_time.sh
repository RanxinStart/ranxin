#!/bin/bash
# Set BUILD_TIME environment variable if not already set
if [ -z "$BUILD_TIME" ]; then
    export BUILD_TIME=$(date +"%Y-%m-%d %H:%M")
fi
echo "export BUILD_TIME=\"$BUILD_TIME\"" >> /etc/profile.d/build_time.sh