#include <stdint.h>
#include <stdio.h>

void raid_init(void);
void raid_reset(uint8_t allow_air_jump);
void raid_step(double yaw, double speed, uint8_t jump, uint8_t attack);
double raid_read(uint32_t field);

static void snapshot(void) {
    for (uint32_t field = 0; field < 8; ++field) {
        printf(field ? ",%.17g" : "%.17g", raid_read(field));
    }
    putchar('\n');
}

int main(void) {
    unsigned int ticks, allow_air_jump;
    int fields;

    raid_init();
    while ((fields = scanf("%u %u", &ticks, &allow_air_jump)) == 2) {
        raid_reset(allow_air_jump != 0);
        snapshot();
        for (unsigned int tick = 0; tick < ticks; ++tick) {
            double yaw, speed;
            unsigned int jump, attack;
            if (scanf("%lf %lf %u %u", &yaw, &speed, &jump, &attack) != 4) {
                return 1;
            }
            raid_step(yaw, speed, jump != 0, attack != 0);
            snapshot();
        }
        raid_reset(allow_air_jump != 0);
        snapshot();
    }
    return fields == EOF ? 0 : 1;
}
