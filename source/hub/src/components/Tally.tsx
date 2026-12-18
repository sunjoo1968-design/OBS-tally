import React from 'react'
import ChannelAssignmentSelector from './ChannelAssignmentSelector'
import { Tally as TallyType } from '../domain/Tally'
import useChannels from '../hooks/useChannels'
import useProgramPreview from '../hooks/useProgramPreview'
import { socket } from '../hooks/useSocket'
import { Paper, Typography } from '@material-ui/core'
import { makeStyles } from '@material-ui/core'
import TallyMenu from './TallyMenu'


const useStyles = makeStyles(theme => {
    return {
        tally: {
            border: "solid 1px " + theme.palette.grey[800],
            width: "100%",
            margin: 0,
            backgroundColor: theme.palette.grey[700],
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            minHeight: "260px",
        },
        borderInPreview: {
            borderColor: theme.palette.success.main,
        },
        borderInProgram: {
            borderColor: theme.palette.error.main,
        },
        borderUnpatched: {
            borderColor: theme.palette.grey[500],
        },
        bgInPreview: {
            backgroundColor: theme.palette.success.main,
        },
        bgInProgram: {
            backgroundColor: theme.palette.error.main,
        },
        bgUnpatched: {
            backgroundColor: theme.palette.grey[500],
        },
        tallyHead: {
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: theme.spacing(1, 1, 1, 2),
            borderBottom: "1px solid " + theme.palette.grey[800],
            minHeight: "48px",
        },
        tallyHeadTitle:  {

        },
        tallyHeadIcon: {

        },
        tallyBody: {
            padding: theme.spacing(1.5, 2),
            boxSizing: "border-box",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            flexGrow: 1,
        },
        legacyAssignment: {
            marginTop: theme.spacing(1),
            color: theme.palette.warning.light,
            fontSize: "0.75rem",
        },
        tallyFoot: {
            padding: theme.spacing(1, 2),
            fontSize: "0.75rem",
            display: "flex",
            justifyContent: "space-between",
            width: "100%",
            boxSizing: "border-box",
            textTransform: "uppercase",
            fontWeight: "bold",
            alignItems: "center",
            borderTop: "1px solid " + theme.palette.grey[800],
            minHeight: "52px",
        },
        connectionConnected: {
            backgroundColor: "#00695c",
            color: "#ffffff",
        },
        connectionMissing: {
            backgroundColor: "#8a5a00",
            color: "#ffffff",
        },
        connectionDisconnected: {
            backgroundColor: theme.palette.grey[800],
            color: theme.palette.grey[300],
        },
        tallyFootItem: {
            textAlign: "center",
            flexGrow: 1,
        },
        connectionDot: {
            borderRadius: "50%",
            display: "inline-block",
            height: "8px",
            marginRight: theme.spacing(0.75),
            width: "8px",
            backgroundColor: "currentColor",
        },
        connectionAddress: {
            color: "inherit",
            fontSize: "0.68rem",
            marginLeft: theme.spacing(1),
            opacity: 0.85,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
        },
    }
})

type TallyProps = {
    tally: TallyType
    className?: string
}

function Tally({ tally, className }: TallyProps) {
    const [rtt,setRtt]=React.useState('')
    const channels = useChannels()
    const [programs, previews] = useProgramPreview()
    const classes = useStyles()

    const patchTally = function (tally, channelId: string|null) {
        socket.emit('tally.patch.channels', tally.name, tally.type, channelId ? [channelId] : [], 'or')
    }
    const patchChannelIds = tally.getPatchChannelIds()
    const assignmentValue = patchChannelIds[0]

    const classRoot: string[] = []
    className && classRoot.push(className)
    classRoot.push(classes.tally)
    const classHead = [classes.tallyHead]
    let dataColor = "idle"
    let isActive = false
    if (!tally.isPatched()) {
        classRoot.push(classes.borderUnpatched)
        dataColor = "unpatched"
    } else if (programs && tally.isIn(programs)) {
        classRoot.push(classes.borderInProgram)
        dataColor = "program"
    } else if (previews && tally.isIn(previews)) {
        classRoot.push(classes.borderInPreview)
        dataColor = "preview"
    }
    if (tally.isActive()) {
        isActive = true
        if (!tally.isPatched()) {
            classHead.push(classes.bgUnpatched)
        } else if (programs && tally.isIn(programs)) {
            classHead.push(classes.bgInProgram)
        } else if (previews && tally.isIn(previews)) {
            classHead.push(classes.bgInPreview)
        }
    }

    const connectionState = tally.isActive() ? (tally.isMissing() ? "missing" : "connected") : "disconnected"
    const connectionClass = connectionState === "connected"
        ? classes.connectionConnected
        : connectionState === "missing" ? classes.connectionMissing : classes.connectionDisconnected
    const connectionAddress = tally.isUdpTally()
        ? (tally.address && tally.port ? `${tally.address}:${tally.port}` : "")
        : (tally.isWebTally() ? tally.connectedClients.map(client => client.address).join(", ") : "")

    return (<>
        <Paper data-color={dataColor} data-isactive={isActive} className={classRoot.join(" ")} data-testid={`tally-${tally.name}`}>
            <div className={classHead.join(" ")}><>
                <div className={classes.tallyHeadTitle}>{tally.name}</div>
                <TallyMenu className={classes.tallyHeadIcon} tally={tally} />
            </></div>
            <div className={classes.tallyBody}>
                <ChannelAssignmentSelector
                    value={assignmentValue}
                    channels={channels}
                    onChange={value => patchTally(tally, value)}
                />
                {patchChannelIds.length > 1 && <Typography className={classes.legacyAssignment}>Legacy combined assignment active</Typography>}
            </div>
            <div className={`${classes.tallyFoot} ${connectionClass}`}>
                <div className={classes.tallyFootItem}><span className={classes.connectionDot} />{connectionState}</div>
                {connectionAddress && <div className={classes.connectionAddress}>{connectionAddress}</div>}
            </div>
            {tally.isUdpTally() && <div style={{padding:"5px 8px",fontSize:12}}>
                {tally.lastReportMs ? "수신 "+new Date(tally.lastReportMs).toLocaleTimeString() : "수신 대기"}
                <button disabled={!tally.isConnected()} onClick={()=>{if(window.confirm(tally.name+" 테스트 점등을 실행할까요?"))socket.emit('tally.highlight',tally.name,tally.type)}}>테스트 점등</button>
                <button disabled={!tally.isConnected()} onClick={()=>{setRtt("측정 중");socket.emit('tally.latency',tally.name,(v:string)=>setRtt(v))}}>지연 측정</button>
                {tally.isConnected() && rtt && <span> RTT {rtt}</span>}
            </div>}
        </Paper>
    </>)
}


export default Tally;
