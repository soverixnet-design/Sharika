package com.soverixnet.sharika;

import java.util.List;
import java.util.function.Predicate;
import java.util.function.ToIntFunction;

/** Try every supported route in priority order before leaving Android on its default. */
final class RoomAudioRoutePolicy {
    private RoomAudioRoutePolicy() {}

    static <T> boolean select(List<T> devices, ToIntFunction<T> priority, Predicate<T> request) {
        for (int preferred = 0; preferred <= 2; preferred++) {
            for (T device : devices) {
                if (priority.applyAsInt(device) != preferred) continue;
                try {
                    if (request.test(device)) return true;
                } catch (IllegalArgumentException | SecurityException unavailable) {
                    // The device may vanish after enumeration, or the Bluetooth
                    // permission may be missing/revoked; try the next route.
                    // (A missing BLUETOOTH_CONNECT used to kill the whole
                    // selection here and strand the room on the earpiece.)
                }
            }
        }
        return false;
    }
}
