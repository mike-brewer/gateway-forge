import React, { useCallback, useMemo, useState } from 'react'
import ControlSectionWrapper from './ControlSectionWrapper'
import { Column, GSpacer, Icon, Row } from '../../../common/dom';
import { Input } from '../../../common/input';
import { useEntitiesStore } from '../../../stores/useEntitiesStore';

function CalendarTimeSection({ calendar, colors }) {
  


    const updateCalendar = useEntitiesStore.getState().update;



    return <ControlSectionWrapper icon='time' label='Time' colors={colors}>
        <Column style={{margin: 10, gap: 5, fontSize: '0.9em'}}>
            <Row>
                <div>Seconds in Minute</div>
                <GSpacer />
                <Input type='number' placeholder='60' value={calendar?.data?.secondsInMinute || ''} style={{width: 80, textAlign: 'center'}}
                    onBlur={(newValue) => updateCalendar(calendar?.id, { data: { ...calendar?.data, secondsInMinute: newValue } })} />
            </Row>
            <Row>
                <div>Minutes in Hour</div>
                <GSpacer />
                <Input type='number' placeholder='60' value={calendar?.data?.minutesInHour || ''} style={{width: 80, textAlign: 'center'}}
                    onBlur={(newValue) => updateCalendar(calendar?.id, { data: { ...calendar?.data, minutesInHour: newValue } })} />
            </Row>
            <Row>
                <div>Hours in Day</div>
                <GSpacer />
                <Input type='number' placeholder='24' value={calendar?.data?.hoursInDay || ''} style={{width: 80, textAlign: 'center'}}
                    onBlur={(newValue) => updateCalendar(calendar?.id, { data: { ...calendar?.data, hoursInDay: newValue } })} />
            </Row>

            <Row>
                <div>Name for Day</div>
                <GSpacer />
                <Input type='text' placeholder='Day' value={calendar?.data?.nameForDay || ''} style={{width: 80, textAlign: 'center'}}
                    onBlur={(newValue) => {
                        updateCalendar(calendar?.id, { data: { ...calendar?.data, nameForDay: newValue } })
                    }} />
            </Row>
            <Row>
                <div>Name for Year</div>
                <GSpacer />
                <Input type='text' placeholder='Year' value={calendar?.data?.nameForYear || ''} style={{width: 80, textAlign: 'center'}}
                    onBlur={(newValue) => {
                        updateCalendar(calendar?.id, { data: { ...calendar?.data, nameForYear: newValue } })
                    }} />
            </Row>
        
        </Column>
        
    </ControlSectionWrapper>
};




export default CalendarTimeSection;